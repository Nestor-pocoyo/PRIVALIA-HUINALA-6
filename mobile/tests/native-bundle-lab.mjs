// Validates the generated public bundle does not silently use web localStorage.
// The actual native plugin must still be tested on Android and iOS devices.
import assert from 'node:assert/strict';
import {createMobileRecovery,createMobileResident,mountMobileResident} from '../web/generated/recovery-bindings.js';
await assert.rejects(createMobileRecovery({projectUrl:'https://localci.supabase.co',publishableKey:'sb_publishable_synthetic123',redirectUrl:'https://recovery.example.invalid/return',storageKey:'sector6-recovery-test'}),/NATIVE_SECURE_STORAGE_REQUIRED/);
console.log('PASS native recovery bundle rejects a non-native environment');
assert.throws(()=>createMobileResident({projectUrl:'https://localci.supabase.co',publishableKey:'sb_publishable_synthetic123',apiOrigin:'https://pilot.example.invalid'}),/NATIVE_PLATFORM_REQUIRED/);
console.log('PASS native resident bundle rejects a non-native environment');
const privateRoot={ownerDocument:{},childNodes:[],replaceChildren(){}};
await assert.rejects(mountMobileResident(privateRoot,{}),/PRIVATE_ACCESS_UNAVAILABLE/);
console.log('PASS private entry remains closed outside the native shell');
