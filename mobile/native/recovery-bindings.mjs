// Bundled only for a native shell. Configuration is passed by the caller and
// never includes a service-role key. Nothing starts until explicitly invoked.
import {Capacitor} from '@capacitor/core';
import {App} from '@capacitor/app';
import {SecureStorage,KeychainAccess} from '@aparajita/capacitor-secure-storage';
import {createClient} from '@supabase/supabase-js';
import {createNativeRecoveryRuntime} from '../web/native-recovery-runtime.mjs';
import {createNativeResidentRuntime} from '../web/native-resident-runtime.mjs';

export function createMobileRecovery({projectUrl,publishableKey,redirectUrl,storageKey,onComplete,onError}={}){
 return createNativeRecoveryRuntime({
  capacitor:Capacitor,secureStorage:SecureStorage,
  whenUnlockedThisDeviceOnly:KeychainAccess.whenUnlockedThisDeviceOnly,
  app:App,createClient,projectUrl,publishableKey,redirectUrl,storageKey,onComplete,onError
 });
}

export function createMobileResident({projectUrl,publishableKey,apiOrigin}={}){
 return createNativeResidentRuntime({capacitor:Capacitor,createClient,projectUrl,publishableKey,apiOrigin});
}

import {mountPrivateResident} from '../web/resident-private-ui.mjs';
import {startResidentShell} from './resident-shell.mjs';

export function mountMobileResident(root,config){
 return startResidentShell(root,config,{
  resident:createMobileResident,recovery:createMobileRecovery,mount:mountPrivateResident
 });
}
