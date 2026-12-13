// Validates the generated public bundle does not silently use web localStorage.
// The actual native plugin must still be tested on Android and iOS devices.
import assert from 'node:assert/strict';
import {createMobileRecovery} from '../web/generated/recovery-bindings.js';
await assert.rejects(createMobileRecovery({projectUrl:'https://localci.supabase.co',publishableKey:'sb_publishable_synthetic123',redirectUrl:'https://recovery.example.invalid/return',storageKey:'sector6-recovery-test'}),/NATIVE_SECURE_STORAGE_REQUIRED/);
console.log('PASS native recovery bundle rejects a non-native environment');
