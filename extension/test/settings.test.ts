import { test } from 'node:test';
import assert from 'node:assert/strict';
import { deliveryFrom, languageFrom } from '../src/settings.ts';

test('deliveryFrom reads the configured delivery', () => {
  assert.equal(deliveryFrom('{"pluginConfigs":{"park":{"options":{"delivery":"send"}}}}'), 'send');
  assert.equal(deliveryFrom('{"pluginConfigs":{"park":{"options":{"delivery":"box"}}}}'), 'box');
});

test('deliveryFrom defaults to box when the value is missing or unknown', () => {
  assert.equal(deliveryFrom('{}'), 'box');
  assert.equal(deliveryFrom('{"pluginConfigs":{"park":{}}}'), 'box');
  assert.equal(deliveryFrom('{"pluginConfigs":{"park":{"options":{"delivery":"x"}}}}'), 'box');
  assert.equal(deliveryFrom('[]'), 'box');
  assert.equal(deliveryFrom('{"pluginConfigs":null}'), 'box');
});

test('deliveryFrom is null without a file or with bad JSON', () => {
  assert.equal(deliveryFrom(null), null);
  assert.equal(deliveryFrom('no json'), null);
});

test('languageFrom follows the setting, auto uses the VS Code language', () => {
  assert.equal(languageFrom('auto', 'es-mx'), 'es');
  assert.equal(languageFrom('auto', 'fr'), 'en');
  assert.equal(languageFrom('en', 'es'), 'en');
  assert.equal(languageFrom('es', 'en'), 'es');
  assert.equal(languageFrom('bogus', 'es'), 'es');
});
