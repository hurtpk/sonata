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

function fixture() {
    let selected = "voice", hooks = 0;
    const exports = {}, source = fs.readFileSync(path.join(__dirname, "../sonata/sameVoice.ts"), "utf8");
    vm.runInNewContext(ts.transpileModule(source, { compilerOptions: { module: ts.ModuleKind.CommonJS, target: ts.ScriptTarget.ES2022 } }).outputText, {
        exports, require: () => ({ SelectedChannelStore: { getVoiceChannelId: () => selected }, useStateFromStores: (_stores, select) => { hooks++; return select(); } })
    });
    return { ...exports, select: id => { selected = id; }, hookCount: () => hooks };
}

test("The voice status patch supports the current streaming branch and the older voice-only label", () => {
    const f = fixture(), patch = f.sameVoicePatches[0].replacement;
    const match = new RegExp(patch.match.source.replaceAll("\\i", "(?:[A-Za-z_$][\\w$]*)"), patch.match.flags);
    for (const streamingBranch of ["", "stream?intl.intl.string(intl.t.eXan7B):"]) {
        const source = `function label(channel,stream){let call=channel.isDM(),title=${streamingBranch}call?intl.intl.string(intl.t["9FaEzi"]):channel.isGuildStageVoice()?intl.intl.string(intl.t.QygGCN):intl.intl.string(intl.t.msxteM);return title}`;
        assert.match(source, match);
        const changed = source.replace(match, (...args) => patch.replace(...args).replaceAll("$self", "plugin"));
        const context = { plugin: f, intl: { intl: { string: value => value }, t: { eXan7B: "Streaming", "9FaEzi": "In a call", QygGCN: "In a stage", msxteM: "In voice" } } };
        vm.runInNewContext(changed, context);
        const channel = { id: "voice", isDM: () => false, isGuildStageVoice: () => false };
        assert.equal(context.label(channel, false), "In same voice");
        f.select("other"); assert.equal(context.label(channel, false), "In voice"); f.select("voice");
        if (streamingBranch) assert.equal(context.label(channel, true), "Streaming");
    }
});

test("Streaming preserves its label without skipping the voice-state hook", () => {
    const f = fixture(), channel = { id: "voice", isDM: () => true };
    assert.equal(f.useSameVoiceLabel(channel, "In a call", false), "In same call");
    assert.equal(f.useSameVoiceLabel(channel, "Streaming", true), "Streaming");
    assert.equal(f.hookCount(), 2);
});
