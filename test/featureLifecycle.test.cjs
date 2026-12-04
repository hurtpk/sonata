/*
 * Vencord, a Discord client mod
 * Copyright (c) 2026 Vendicated and contributors
 * SPDX-License-Identifier: GPL-3.0-or-later
 */

const assert = require("node:assert/strict");
const fs = require("node:fs");
const path = require("node:path");
const test = require("node:test");
const vm = require("node:vm");
const ts = require("typescript");

const base = path.resolve(__dirname, "..");
function declarations(file, kind, names) {
    const source = fs.readFileSync(path.join(base, file), "utf8"), ast = ts.createSourceFile(file, source, ts.ScriptTarget.Latest, true), found = [];
    function visit(node) {
        if (kind(node) && node.name && names.includes(node.name.getText(ast))) found.push(node.getText(ast));
        ts.forEachChild(node, visit);
    }
    visit(ast); assert.equal(found.length, names.length, file);
    return found;
}
const compile = source => ts.transpileModule(source, { compilerOptions: { target: ts.ScriptTarget.ES2022, jsx: ts.JsxEmit.React } }).outputText;

for (const [feature, loader] of [
    ["sonataBadge", "loadSonataUsers"], ["tiktokTracker", "loadAccounts"], ["wallet", "loadWallet"],
    ["splitView", "DataStore"], ["stickyMessage", "DataStore"], ["invites/inviteManager", "loadInvites"],
    ["messageLogger/messageLoggerEnhanced", "Native"], ["scheduledMessages", "loadQueue"], ["reminders", "loadReminders"], ["streaks", "loadStreaks"]
]) test(feature + " does not attach listeners, mount UI or start timers after being disabled during loading", async () => {
    const methods = declarations("features/" + feature + "/index.tsx", ts.isMethodDeclaration, ["start", "stop"]);
    let release, late = 0;
    const loading = new Promise(resolve => { release = resolve; }), noop = () => {};
    const context = {
        Promise, DataStore: { get: () => loading }, Native: { init: noop, getSettings: () => loading },
        document: { addEventListener: () => late++, removeEventListener: noop, createElement: () => { late++; return {}; }, body: { appendChild: () => late++ } },
        window: { addEventListener: () => late++, removeEventListener: noop },
        setTimeout: () => { late++; return 1; }, setInterval: () => { late++; return 1; }, clearTimeout: noop, clearInterval: noop,
        syncOpts: noop, onPaste: noop, onWake: noop, settings: { store: { clearLogsOnRestart: false } },
        SettingsStore: { addChangeListener: () => late++, removeChangeListener: noop }, MARKER_PATH: "marker", onSetting: noop,
        startSchedule: () => late++, stopSchedule: noop, startAlerts: () => late++, stopAlerts: noop, applyAlerts: noop, applyQr: noop,
        startScheduler: () => late++, stopScheduler: noop, addDockButtonOnce: () => late++,
        setupContextMenuPatches: noop, removeContextMenuBindings: noop, MessageStore: { getMessage: noop },
        KEY: "key", mountBanners: noop, unmountBanners: noop
    };
    if (!["DataStore", "Native"].includes(loader)) context[loader] = () => loading;
    const plugin = vm.runInNewContext(compile(`let startupGeneration=0,generation=0,active=false,running=false;
        let root,host,state,stickies,oldGetMessage,autoCleanupTimer,timer,poll,unsub,unsubscribe,reminderTimer;
        ({${methods.join(",\n")}})`), context);
    const starting = plugin.start(); plugin.stop(); release({}); await starting;
    assert.equal(late, 0);
});

function controller(plugin) {
    const functions = declarations("index.tsx", ts.isFunctionDeclaration, ["startFeature", "stopFeature"]), running = new Set(), errors = new Map();
    const noop = () => {}, context = {
        Promise, Error, performance: { now: () => 0 }, FEATURES: { sample: plugin }, running, startErrors: errors, startTimes: new Map(), featureStarts: new Map(), fluxSubscriptions: new Map(), fluxOf: {},
        canUseSonata: () => true, captureMenuPatches: (_key, run) => run(),
        startPlugin: value => { value.start?.(); value.started = true; return true; }, stopPlugin: value => { value.stop?.(); value.started = false; },
        logger: { error: noop }, syncTrayButton: noop, releaseMenuPatches: noop, removeTrayButton: noop,
        FluxDispatcher: { subscribe: noop, unsubscribe: noop }
    };
    const api = vm.runInNewContext(compile(functions.join("\n") + "\n({startFeature,stopFeature})"), context);
    return { ...api, running, errors };
}

test("An asynchronous feature startup failure is recorded and the feature is stopped", async () => {
    let stopped = 0;
    const plugin = { name: "Sample", start: async () => { throw Error("Storage could not load"); }, stop: () => stopped++ }, original = plugin.start;
    const f = controller(plugin); f.startFeature("sample");
    await new Promise(setImmediate);
    assert.equal(plugin.start, original); assert.equal(stopped, 1);
    assert.equal(f.running.has("sample"), false); assert.equal(f.errors.get("sample"), "Storage could not load");
});

test("A stale startup rejection cannot stop a newer successful feature start", async () => {
    let reject;
    const first = new Promise((_resolve, fail) => { reject = fail; });
    const plugin = { name: "Sample", start: () => first, stop() {} }, f = controller(plugin);
    f.startFeature("sample"); f.stopFeature("sample"); plugin.start = async () => {}; f.startFeature("sample");
    reject(Error("Old startup failed")); await new Promise(setImmediate);
    assert.equal(f.running.has("sample"), true); assert.equal(f.errors.size, 0);
});

test("Stopping scheduled messages prevents later messages in an in-flight batch from sending", async () => {
    let release;
    const held = new Promise(resolve => { release = resolve; }), sent = [], intervals = new Set();
    let queue = [1, 2].map(id => ({ id, channelId: "channel", content: "Fixture " + id, sendAt: Date.now(), repeat: "none", status: "pending" }));
    const Q = { isLoaded: () => true, pending: () => queue, recordHistory() {}, removeItem: id => { queue = queue.filter(item => item.id !== id); } };
    const exports = {}, source = fs.readFileSync(path.join(base, "features/scheduledMessages/scheduler.ts"), "utf8");
    vm.runInNewContext(ts.transpileModule(source, { compilerOptions: { module: ts.ModuleKind.CommonJS, target: ts.ScriptTarget.ES2022 } }).outputText, {
        exports, document: { hidden: false, addEventListener() {}, removeEventListener() {} }, window: { addEventListener() {}, removeEventListener() {} },
        setInterval: fn => { intervals.add(fn); return fn; }, clearInterval: fn => intervals.delete(fn), setTimeout: fn => queueMicrotask(fn),
        require: name => name === "./store" ? Q : name === "@utils/discord" ? { sendMessage: (_channel, message) => { sent.push(message.content); return held; } } : { ChannelStore: { getChannel: () => ({}) }, showToast() {} }
    });
    exports.startScheduler(); assert.deepEqual(sent, ["Fixture 1"]);
    exports.stopScheduler(); release(); await new Promise(setImmediate);
    assert.deepEqual(sent, ["Fixture 1"]); assert.equal(queue.length, 1); assert.equal(intervals.size, 0);
});

test("A Steam check finishing after stop cannot restart its background timer", async () => {
    let release;
    const held = new Promise(resolve => { release = resolve; }), timers = new Set(), exports = {};
    const source = fs.readFileSync(path.join(base, "features/games/steam/check.ts"), "utf8");
    vm.runInNewContext(ts.transpileModule(source, { compilerOptions: { module: ts.ModuleKind.CommonJS, target: ts.ScriptTarget.ES2022 } }).outputText, {
        exports, VencordNative: { pluginHelpers: { Sonata: { steamItems: () => held } } },
        setTimeout: fn => { timers.add(fn); return fn; }, clearTimeout: fn => timers.delete(fn),
        require: name => name === "./store" ? { games: () => [{ appid: 1 }], game: () => undefined, updateGame() {} } : { showNotification() {} }
    });
    exports.startChecks(); const running = exports.runCheck(); exports.stopChecks(); release({ ok: true, items: [] }); await running;
    assert.equal(timers.size, 0); assert.equal(exports.status.nextRun, 0);
});

test("Auto Volume cannot change volumes or start polling after being disabled during loading", async () => {
    const functions = declarations("features/autoVolume/balancer.ts", ts.isFunctionDeclaration, ["startBalancer", "stopBalancer"]);
    let release, effects = 0;
    const held = new Promise(resolve => { release = resolve; });
    const api = vm.runInNewContext(compile(`let generation=0,active=false,getSettings,ours,allowed,timer,channelId;
        const manual=new Set(),people=new Map(),log=[];
        ${functions.join("\n").replaceAll("export ", "")}
        ({startBalancer,stopBalancer})`), {
        Promise, Set, Map, DataStore: { get: () => held }, STORE_KEY: "volumes", ALLOW_KEY: "allowed", MANUAL_KEY: "manual", SCALE_KEY: "scale",
        setInterval: () => effects++, clearInterval() {}, syncMembers: () => effects++
    });
    const starting = api.startBalancer(() => ({})); api.stopBalancer(); release({}); await starting;
    assert.equal(effects, 0);
});
