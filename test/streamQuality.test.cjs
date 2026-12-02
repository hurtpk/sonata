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
const source = fs.readFileSync(path.join(__dirname, "../features/streamQuality/index.tsx"), "utf8");
function fixture() {
    const store = { active: true, resolution: "0", fps: "0", bitrate: "0" };
    const context = { exports: {}, require: name => {
        if (name === "@utils/types") return { __esModule: true, default: value => value, OptionType: {} };
        if (name.endsWith("featureSettings")) return { defineFeatureSettings: () => ({ store }) };
        if (name === "@api/Settings") return { migrateSettingsFromPlugin() {} };
        if (name === "@shared/debounce") return { debounce: fn => fn };
        if (name === "@utils/css") return { classNameFactory: () => () => "" };
        if (name === "@webpack") return { findByPropsLazy: () => ({}) };
        return {};
    }};
    const compiled = ts.transpileModule(source, { compilerOptions: { module: ts.ModuleKind.CommonJS, target: ts.ScriptTarget.ES2022, jsx: ts.JsxEmit.React } }).outputText;
    vm.runInNewContext(compiled, context);
    return { plugin: context.exports.default, store };
}
test("Default stream quality preserves Discord's selected encoding settings", () => {
    const { plugin } = fixture();
    assert.deepEqual(Array.from(plugin.captureOptions({}, 1280, 720, 30)), [1280, 720, 30]);
    const quality = { capture: { width: 1280, height: 720, framerate: 30 }, encode: { width: 640, height: 360, framerate: 15, pixelCount: 230400 }, bitrateTarget: 500000 };
    assert.equal(plugin.normalizeGoLiveQuality(quality), quality);
});
test("Custom capture quality leaves mobile receiver encoding limits intact", () => {
    const { plugin, store } = fixture(); store.resolution = "1440"; store.fps = "120";
    const encode = { width: 640, height: 360, framerate: 15, pixelCount: 230400 };
    const quality = plugin.normalizeGoLiveQuality({ capture: { width: 1280, height: 720, framerate: 30 }, encode, bitrateTarget: 500000 });
    assert.equal(quality.capture.height, 1440); assert.equal(quality.capture.framerate, 120);
    assert.equal(JSON.stringify(quality.encode), JSON.stringify(encode)); assert.equal(quality.bitrateTarget, 500000);
    store.active = false;
    assert.deepEqual(Array.from(plugin.captureOptions({}, 1280, 720, 30)), [1280, 720, 30]);
    assert(!plugin.patches.some(p => JSON.stringify(p).includes("remoteSinkWants")));
});
