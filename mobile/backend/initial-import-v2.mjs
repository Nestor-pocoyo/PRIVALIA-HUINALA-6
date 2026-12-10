// Trusted server adapter; no connection configuration, no network on its own.
import {inspectSnapshotV2} from './sync-contract-v2.mjs';
export async function importInitialV2(client,snapshot){
 const report=inspectSnapshotV2(snapshot);
 if(report.pending_payments_cents||report.unrecognized_payments_cents)throw Error('UNSUPPORTED_PAYMENT_STATE');
 const refs=new Set(['charges','payments','allocations','historical_coverage','receipts'].flatMap(k=>snapshot[k].map(r=>r.home_ref)));
 if(refs.size!==1)throw Error('SINGLE_HOME_REQUIRED');
 const result=await client.query('select sector6.import_initial_v2($1::jsonb,$2::text) as outcome',[JSON.stringify(snapshot),report.digest]);
 const outcome=result.rows?.[0]?.outcome;
 if(!['imported','duplicate'].includes(outcome))throw Error('INVALID_IMPORT_RESULT');
 return {outcome,report};
}
