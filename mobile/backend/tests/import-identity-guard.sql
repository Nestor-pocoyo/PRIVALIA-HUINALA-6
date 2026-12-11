\set ON_ERROR_STOP on
\ir ../008_import_identity_guard_lab.sql
begin;
do $$
declare a text:=repeat('a',64); b text:=repeat('b',64);
begin
 if sector6.register_import_batch('LAB-ORIGINAL',2,a)<>'new' then raise exception 'original not accepted';end if;
 if sector6.register_import_batch('LAB-ALIAS',2,a)<>'duplicate' then raise exception 'alias not recognized';end if;
 if sector6.register_import_batch('LAB-ALIAS',2,a)<>'duplicate' then raise exception 'alias replay not recognized';end if;
 if (select canonical_batch_id from sector6.import_batch_aliases where batch_id='LAB-ALIAS') is distinct from 'LAB-ORIGINAL' then raise exception 'alias not persisted';end if;
 begin
  perform sector6.register_import_batch('LAB-ALIAS',2,b);
  raise exception 'alias reused for changed contents';
 exception when unique_violation then if sqlerrm<>'BATCH_ID_CONFLICT' then raise;end if;end;
 begin
  perform sector6.register_import_batch('LAB-ALIAS',1,a);
  raise exception 'alias reused for changed version';
 exception when unique_violation then if sqlerrm<>'BATCH_ID_CONFLICT' then raise;end if;end;
 if (select count(*) from sector6.import_batches)<>1 then raise exception 'duplicate created canonical batch';end if;
 if (select count(*) from sector6.import_batch_aliases)<>1 then raise exception 'incorrect alias count';end if;
end $$;
savepoint before_alias;
select sector6.register_import_batch('LAB-ROLLED-BACK',2,repeat('a',64));
rollback to before_alias;
do $$begin
 if exists(select 1 from sector6.import_batch_aliases where batch_id='LAB-ROLLED-BACK') then raise exception 'alias rollback failed';end if;
 if sector6.register_import_batch('LAB-ROLLED-BACK',2,repeat('b',64))<>'new' then raise exception 'rollback identity not reusable';end if;
end$$;
set local role authenticated;
do $$begin
 begin perform 1 from sector6.import_batch_aliases;raise exception 'resident can read alias';exception when insufficient_privilege then null;end;
 begin perform sector6.register_import_batch('LAB-DENIED',2,repeat('c',64));raise exception 'resident can register';exception when insufficient_privilege then null;end;
end$$;
reset role;
rollback;
select 'PASS: immutable batch identities, alias replay, rollback and authorization' as result;
