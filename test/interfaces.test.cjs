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
    const React = { createElement: (type, props, ...children) => ({ type, props: { ...props, children: children.length === 1 ? children[0] : children } }) };
    let state, dependency, effects = [];
    const common = {
        useState: initial => [state === undefined ? state = initial : state, value => { state = value; }],
        useEffect: (effect, values) => { if (dependency !== values[0]) { dependency = values[0]; effects.push(effect); } }
    };
    const OptionType = { BOOLEAN: 1, SELECT: 2, SLIDER: 3, STRING: 4, NUMBER: 5 };
    function load(name, imports, expose = "") {
        const source = fs.readFileSync(path.join(__dirname, "../features/_shared/", name + ".tsx"), "utf8");
        const code = ts.transpileModule(source + expose, { compilerOptions: { target: ts.ScriptTarget.ES2022, module: ts.ModuleKind.CommonJS, jsx: ts.JsxEmit.React } }).outputText;
        const exports = {};
        vm.runInNewContext(code, { exports, React, require: id => { assert(id in imports, id); return imports[id]; } });
        return exports;
    }
    const parts = load("WindowParts", { "@utils/misc": { classes: (...values) => values.filter(Boolean).join(" ") }, "../../utilities/icons": { SonataLabel: "Label" } });
    const form = load("SettingsForm", { "@webpack/common": common, "@utils/types": { OptionType }, "@components/settings/tabs/plugins/components": { OptionComponentMap: {} }, "./WindowParts": parts }, "\nexport { TextOption };\n");
    return { parts, form, OptionType, render: props => { form.TextOption(props); for (const effect of effects) effect(); effects = []; return form.TextOption(props); } };
}

test("Setting text and number fields follow a reset while allowing an unfinished numeric draft", () => {
    const f = fixture(), saved = [], props = { def: { type: f.OptionType.NUMBER }, value: 20, label: "Volume", disabled: false, onChange: value => saved.push(value) };
    let input = f.render(props);
    input.props.onChange({ currentTarget: { value: "" } });
    input = f.render(props);
    assert.equal(input.props.value, "");
    assert.equal(saved.length, 0);
    input.props.onChange({ currentTarget: { value: "42" } });
    assert.deepEqual(saved, [42]);
    assert.equal(f.render({ ...props, value: 42 }).props.value, "42");
    assert.equal(f.render({ ...props, value: 10 }).props.value, "10");
});

test("Disabled select and stepped slider settings disable every choice button", () => {
    const { parts, form, OptionType } = fixture();
    for (const def of [{ type: OptionType.SELECT, options: [{ label: "First", value: 1 }, { label: "Second", value: 2 }] }, { type: OptionType.SLIDER, markers: [1, 2], default: 1 }]) {
        const row = form.OptionRow({ id: "setting", def: { ...def, description: "Setting.", disabled: true }, store: { setting: 1 }, settings: {}, onChange: () => assert.fail("Disabled setting changed") });
        const choice = row.props.children;
        assert.equal(choice.props.disabled, true);
        const rendered = parts.Choice(choice.props);
        assert(rendered.props.children.every(button => button.props.disabled));
    }
});

test("Custom list widths leave the split layout free to stack on narrow windows", () => {
    const { parts } = fixture();
    const split = parts.Split({ list: "List", children: "Details", listWidth: 310 });
    assert.equal(split.props.style["--sw-list-width"], "310px");
    assert.equal(split.props.style.gridTemplateColumns, undefined);
});
