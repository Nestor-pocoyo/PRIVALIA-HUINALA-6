// Adapter prepared for @aparajita/capacitor-secure-storage 8.0.1. The plugin
// and native projects must be installed, reviewed and tested before use.
// Its browser implementation is localStorage; never allow it here.
export function createNativeRecoveryStore({capacitor,secureStorage,whenUnlockedThisDeviceOnly}={}){
 if(!capacitor?.isNativePlatform?.()||!['android','ios'].includes(capacitor.getPlatform?.())||!capacitor.isPluginAvailable?.('SecureStorage')||
  typeof secureStorage?.get!=='function'||typeof secureStorage?.set!=='function'||typeof secureStorage?.remove!=='function'||
  !Number.isInteger(whenUnlockedThisDeviceOnly))throw Error('NATIVE_SECURE_STORAGE_REQUIRED');
 function validate(key){if(typeof key!=='string'||!/^sector6-recovery-[A-Za-z0-9_-]{1,190}$/.test(key))throw Error('INVALID_STORAGE_KEY')}
 return Object.freeze({
  async getItem(key){validate(key);try{const value=await secureStorage.get(key,false,false);if(value===null||typeof value==='string')return value;throw Error()}catch{throw Error('SECURE_STORAGE_UNAVAILABLE')}},
  async setItem(key,value){validate(key);if(typeof value!=='string'||value.length>4096)throw Error('INVALID_STORAGE_VALUE');try{await secureStorage.set(key,value,false,false,whenUnlockedThisDeviceOnly)}catch{throw Error('SECURE_STORAGE_UNAVAILABLE')}},
  async removeItem(key){validate(key);try{await secureStorage.remove(key,false)}catch{throw Error('SECURE_STORAGE_UNAVAILABLE')}}
 });
}
