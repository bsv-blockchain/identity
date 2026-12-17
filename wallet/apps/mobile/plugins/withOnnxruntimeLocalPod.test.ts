import type { ExportedConfig } from 'expo/config-plugins';
import { describe, expect, it } from 'vitest';
import withOnnxruntimeLocalPod, { POD_LINE, addLocalPod } from './withOnnxruntimeLocalPod';

const PODFILE = `prepare_react_native_project!

target 'Assert' do
  use_expo_modules!

  config = use_native_modules!(config_command)
end
`;

describe('onnxruntime-c local pod config plugin', () => {
  it('adds the local pod at the top of the app target', () => {
    const out = addLocalPod(PODFILE);
    expect(out).toContain(`  use_expo_modules!\n${POD_LINE}\n`);
    expect(POD_LINE).toContain(`pod 'onnxruntime-c', :path => '../vendor/onnxruntime-c'`);
  });

  it('adds it once when prebuild runs again', () => {
    const out = addLocalPod(addLocalPod(PODFILE));
    expect(out.split(POD_LINE).length - 1).toBe(1);
  });

  it('fails loudly when the Podfile has no use_expo_modules! line', () => {
    expect(() => addLocalPod("target 'Assert' do\nend\n")).toThrow(/use_expo_modules/);
  });

  it('builds the pod and edits the Podfile in iOS prebuild only', () => {
    const config: ExportedConfig = withOnnxruntimeLocalPod({ name: 'Assert', slug: 'assert' });
    expect(Object.keys(config.mods?.ios ?? {}).sort()).toEqual(['dangerous', 'podfile']);
    expect(config.mods?.android).toBeUndefined();
  });
});
