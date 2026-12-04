/*
 * Vencord, a Discord client mod
 * Copyright (c) 2026 Vendicated and contributors
 * SPDX-License-Identifier: GPL-3.0-or-later
 */

import "../_shared/tool.css";
import "./styles.css";

import { showNotification } from "@api/Notifications";
import { Settings } from "@api/Settings";
import definePlugin, { OptionType } from "@utils/types";

import { defineFeatureSettings, isFeatureRunning, QOL_NAME } from "../../featureSettings";
import { refreshDock } from "../../utilities/dock";
import { registerCustomDockButton } from "../../utilities/shared";
import { loadBirthdays } from "../birthdayReminders/store";
import { isLoaded, loadQueue } from "../scheduledMessages/store";
import { loadImports } from "./ics";
import { openCalendar } from "./Panel";
import { getReminders, loadReminders, onRemindersChange, takeDue } from "./reminders";
import type { SourceOptions } from "./sources";

export const settings = defineFeatureSettings("calendar", {
    weekStart: {
        type: OptionType.SELECT,
        description: "First day of the week",
        options: [
            { label: "Monday", value: 1, default: true },
            { label: "Sunday", value: 0 },
        ],
    },
    interestedOnly: {
        type: OptionType.BOOLEAN,
        description: "Only show server events you've marked yourself interested in",
        default: false,
    },
    showBirthdays: { type: OptionType.BOOLEAN, description: "Show birthdays", default: true, hidden: true },
    showScheduled: { type: OptionType.BOOLEAN, description: "Show scheduled messages", default: true, hidden: true },
    showEvents: { type: OptionType.BOOLEAN, description: "Show server events", default: true, hidden: true },
    showReminders: { type: OptionType.BOOLEAN, description: "Show reminders", default: true, hidden: true },
    showImported: { type: OptionType.BOOLEAN, description: "Show imported calendars", default: true, hidden: true },
    showPackages: { type: OptionType.BOOLEAN, description: "Show parcels from Package Tracker", default: true, hidden: true },
    showEpisodes: { type: OptionType.BOOLEAN, description: "Show new episodes from Show Tracker", default: true, hidden: true },
    showWeather: { type: OptionType.BOOLEAN, description: "Show the weather forecast on each day", default: true, hidden: true },
    addedToDock: {
        type: OptionType.BOOLEAN,
        description: "Internal: the dock button was added once (removing it from the dock keeps it removed).",
        default: false,
        hidden: true,
    },
});

const SETTING_FOR: Record<keyof SourceOptions, string> = {
    birthdays: "showBirthdays", scheduled: "showScheduled", events: "showEvents", reminders: "showReminders", imported: "showImported", packages: "showPackages", episodes: "showEpisodes", weather: "showWeather", interestedOnly: "interestedOnly",
};

function open() {
    const s = settings.store as any;
    openCalendar(Number(settings.store.weekStart) === 0 ? 0 : 1, {
        birthdays: s.showBirthdays, scheduled: s.showScheduled, events: s.showEvents, reminders: s.showReminders, imported: s.showImported !== false, packages: s.showPackages !== false, episodes: s.showEpisodes !== false, weather: s.showWeather !== false, interestedOnly: s.interestedOnly,
    }, (k, v) => { s[SETTING_FOR[k]] = v; });
}

/** Put a Calendar button on the dock the first time, like adding it from Plugin Utilities → Dock. */
function addDockButtonOnce() {
    if (settings.store.addedToDock) return;
    settings.store.addedToDock = true;
    const store = Settings.plugins[QOL_NAME];
    let custom: Record<string, string> = {};
    try { custom = JSON.parse(store.customDock || "{}") ?? {}; } catch { }
    const id = "opticord:calendar";
    if (custom[id]) return;
    store.customDock = JSON.stringify({ ...custom, [id]: "calendar" });
    registerCustomDockButton(id, "calendar");
    refreshDock();
}

function checkReminders() {
    for (const r of takeDue()) {
        showNotification({ title: "🔔 Reminder", body: r.title, onClick: open });
    }
}

let timer: ReturnType<typeof setTimeout> | undefined;
let unsubscribe: (() => void) | undefined;
let generation = 0, active = false, checking = false;

function scheduleCheck() {
    if (!active || checking) return;
    checking = true;
    try { checkReminders(); } finally { checking = false; }
    clearTimeout(timer);
    const next = Math.min(...getReminders().filter(reminder => !reminder.done).map(reminder => reminder.at));
    timer = Number.isFinite(next) ? setTimeout(scheduleCheck, Math.max(0, Math.min(next - Date.now(), 2 ** 31 - 1))) : undefined;
}

const onWake = () => { if (!document.hidden) scheduleCheck(); };

export default definePlugin({
    name: "Calendar",
    description: "One small calendar with your birthdays, scheduled messages, reminders and server events — plus calendars you import (.ics files or links), and export to any calendar app. Opened from its dock button.",
    authors: [{ name: "aiqen", id: 779172192461783110n }],
    settings,

    openSettingsModal: open,

    async start() {
        const started = ++generation;
        // The calendar also shows saved birthdays / scheduled messages while those features are off.
        if (!isFeatureRunning("birthdayReminders")) loadBirthdays();
        if (!isLoaded()) loadQueue();
        await loadReminders();
        await loadImports();
        if (started !== generation) return;
        active = true;
        unsubscribe = onRemindersChange(scheduleCheck);
        document.addEventListener("visibilitychange", onWake);
        window.addEventListener("focus", onWake);
        scheduleCheck();
        addDockButtonOnce();
    },

    stop() {
        generation++;
        active = false;
        clearTimeout(timer);
        timer = undefined;
        unsubscribe?.();
        unsubscribe = undefined;
        document.removeEventListener("visibilitychange", onWake);
        window.removeEventListener("focus", onWake);
    },
});
