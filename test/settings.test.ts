import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { test } from "node:test";
import { DEFAULTS, readSettings, SETTINGS_VERSION, SITES, USERNAME_MAX } from "../src/settings.ts";
import { CONTROLS } from "../src/sources.ts";

const file = JSON.parse(readFileSync(new URL("../src/appmeta/settings.json", import.meta.url), "utf8"));
const fields = file.fields;

test("settings.ts matches appmeta/settings.json", () => {
  assert.equal(file.version, SETTINGS_VERSION);
  assert.equal(fields.site.default, DEFAULTS.site);
  assert.deepEqual(fields.site.options.map((o: { value: string }) => o.value), SITES);
  assert.equal(fields.username.default, DEFAULTS.username);
  assert.equal(fields.username.max_length, USERNAME_MAX);
  assert.equal(fields.control.default, DEFAULTS.control);
  assert.deepEqual(fields.control.options.map((o: { value: string }) => o.value), CONTROLS);
  assert.equal(fields.show_name.default, DEFAULTS.showName);
  assert.equal(fields.show_site.default, DEFAULTS.showSite);
  assert.equal(fields.sound.default, DEFAULTS.sound);
});

test("labels are printable ASCII, as the bar shows them", () => {
  for (const field of Object.values(fields) as { label: string; description?: string }[]) {
    assert.match(field.label + (field.description ?? ""), /^[\x20-\x7e]*$/);
  }
});

test("stored values are read, bad ones fall back to the defaults", () => {
  assert.deepEqual(readSettings(undefined), DEFAULTS);
  assert.deepEqual(readSettings({ site: "chesscom", username: "  Hikaru ", control: "rapid", show_name: false, show_site: false, sound: false }), {
    site: "chesscom",
    username: "Hikaru",
    control: "rapid",
    showName: false,
    showSite: false,
    sound: false,
  });
  assert.deepEqual(readSettings({ site: "fics", username: "   ", control: "fast", show_name: 1, show_site: "no", sound: "yes" }), DEFAULTS);
});
