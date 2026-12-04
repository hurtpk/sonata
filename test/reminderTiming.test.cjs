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

function fixture(feature, hour = 10, deferred = false) {
    let now = new Date(2026, 11, 4, hour).getTime(), sequence = 0, release;
    const timers = new Map(), events = new Map(), notices = [], definitions = {}, modules = new Map();
    const pending = deferred ? new Promise(resolve => { release = resolve; }) : Promise.resolve(feature === "calendar" ? [] : {});
    class ClockDate extends Date { constructor(...args) { super(...(args.length ? args : [now])); } static now() { return now; } }
    const document = { hidden: false, addEventListener: (type, fn) => events.set("document:" + type, fn), removeEventListener: type => events.delete("document:" + type) };
    const window = { addEventListener: (type, fn) => events.set("window:" + type, fn), removeEventListener: type => events.delete("window:" + type) };
    const settings = {};
    const imports = {
        "@api/DataStore": { get: () => pending, set: async () => {} },
        "@api/Notifications": { showNotification: notice => notices.push(notice) },
        "@api/Settings": { Settings: { plugins: { Sonata: {} } } },
        "@utils/discord": { openPrivateChannel() {} },
        "@utils/types": { __esModule: true, default: plugin => plugin, OptionType: {} },
        "@webpack/common": { UserStore: { getCurrentUser: () => ({ id: "me" }) } },
        "../../featureSettings": { QOL_NAME: "Sonata", isFeatureRunning: () => true, defineFeatureSettings: (_key, defs) => {
            Object.assign(definitions, defs);
            for (const [key, def] of Object.entries(defs)) settings[key] = def.default;
            return { store: settings };
        } },
        "../_shared/effects": { playEffect() {} },
        "../../utilities/icons": {},
        "../../utilities/dock": { refreshDock() {} },
        "../../utilities/shared": { registerCustomDockButton() {} },
        "../birthdayReminders/store": { loadBirthdays: async () => {} },
        "../scheduledMessages/store": { isLoaded: () => true },
        "./ics": { loadImports: async () => {} },
        "./Panel": { avatarUrl: () => "", openBirthdays() {}, openCalendar() {} }
    };
    function load(file) {
        if (modules.has(file)) return modules.get(file);
        const exports = {};
        modules.set(file, exports);
        const source = fs.readFileSync(file, "utf8");
        const compiled = ts.transpileModule(source, { compilerOptions: { module: ts.ModuleKind.CommonJS, target: ts.ScriptTarget.ES2022, jsx: ts.JsxEmit.React } }).outputText;
        vm.runInNewContext(compiled, {
            exports, Date: ClockDate, document, window,
            setTimeout: (fn, delay) => { const id = ++sequence; timers.set(id, { fn, at: now + delay }); return id; },
            clearTimeout: id => timers.delete(id),
            require: name => {
                if (name.endsWith(".css")) return {};
                if (name in imports) return imports[name];
                if (name.startsWith(".")) return load(path.resolve(path.dirname(file), name + ".ts"));
                assert.fail("Unexpected import " + name);
            }
        });
        return exports;
    }
    const base = path.resolve(__dirname, "../features", feature), plugin = load(path.join(base, "index.tsx")).default;
    const store = load(path.join(base, feature === "calendar" ? "reminders.ts" : "store.ts"));
    return {
        plugin, store, notices, timers, events, settings, release: value => release(value),
        change: (key, value) => { settings[key] = value; definitions[key].onChange(); },
        advance: (milliseconds, fire = true) => {
            now += milliseconds;
            if (fire) for (let count = 0; count < 100; count++) {
                const due = [...timers].find(([, timer]) => timer.at <= now);
                if (!due) break;
                timers.delete(due[0]); due[1].fn();
            }
        },
        wake: () => events.get("window:focus")?.(), now: () => now
    };
}

const birthday = { userId: "friend", name: "Friend", month: 12, day: 4 };

test("Saving an already due birthday notifies immediately and never duplicates after edits or wake", async () => {
    const f = fixture("birthdayReminders");
    await f.plugin.start();
    f.store.setBirthday(birthday);
    assert.equal(f.notices.length, 1);
    f.store.setBirthday({ ...birthday, name: "New name" }); f.wake();
    assert.equal(f.notices.length, 1);
    await f.store.loadBirthdays(); f.wake();
    assert.equal(f.notices.length, 1);
    f.plugin.stop(); assert.equal(f.timers.size, 0); assert.equal(f.events.size, 0);
});

test("Birthday reminders respect the selected local hour and fire at the deadline", async () => {
    const f = fixture("birthdayReminders", 8);
    await f.plugin.start(); f.store.setBirthday(birthday);
    assert.equal(f.notices.length, 0);
    f.advance(60 * 60_000 - 1); assert.equal(f.notices.length, 0);
    f.advance(1); assert.equal(f.notices.length, 1);
    f.plugin.stop();
});

test("Changing reminder settings or returning from sleep checks due birthdays immediately", async () => {
    const f = fixture("birthdayReminders", 8);
    await f.plugin.start(); f.change("remindHour", 12); f.store.setBirthday(birthday);
    f.advance(3 * 60 * 60_000, false); f.wake(); assert.equal(f.notices.length, 0);
    f.change("remindHour", 10); assert.equal(f.notices.length, 1);
    f.plugin.stop();
});

test("Birthday day-before reminders can be enabled immediately without repeating", async () => {
    const f = fixture("birthdayReminders");
    await f.plugin.start(); f.change("remindDayBefore", false);
    f.store.setBirthday({ ...birthday, day: 5 }); assert.equal(f.notices.length, 0);
    f.change("remindDayBefore", true); assert.equal(f.notices.length, 1);
    f.wake(); assert.equal(f.notices.length, 1); f.plugin.stop();
});

for (const feature of ["birthdayReminders", "calendar"]) test(feature + " cannot restart itself after being stopped during storage loading", async () => {
    const f = fixture(feature, 10, true), starting = f.plugin.start();
    f.plugin.stop(); f.release(feature === "calendar" ? [] : { friend: birthday }); await starting;
    assert.equal(f.notices.length, 0); assert.equal(f.timers.size, 0); assert.equal(f.events.size, 0);
});

test("Calendar reminders rearm immediately after changes and fire exactly once at their due time", async () => {
    const f = fixture("calendar");
    await f.plugin.start(); f.store.addReminder("Ready", f.now() + 1000);
    f.advance(999); assert.equal(f.notices.length, 0);
    f.advance(1); assert.equal(f.notices.length, 1); assert.equal(f.notices[0].body, "Ready");
    f.wake(); assert.equal(f.notices.length, 1);
    f.store.addReminder("Due now", f.now()); assert.equal(f.notices.length, 2);
    f.store.addReminder("Cancelled", f.now() + 1000); f.plugin.stop(); f.advance(1000);
    assert.equal(f.notices.length, 2); assert.equal(f.timers.size, 0);
});
