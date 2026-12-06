import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';
import { after, before, test } from 'node:test';
import { assertFails, assertSucceeds, initializeTestEnvironment } from '@firebase/rules-unit-testing';
import { deleteDoc, doc, getDoc, setDoc } from 'firebase/firestore';

const projectId = 'demo-controle-financeiro';
const rules = await readFile(new URL('../firestore.rules', import.meta.url), 'utf8');
let testEnv;

before(async () => {
  testEnv = await initializeTestEnvironment({
    projectId,
    firestore: {rules}
  });
});

after(async () => {
  await testEnv.cleanup();
});

test('isolates private month data between two authenticated users', async () => {
  const alice = testEnv.authenticatedContext('alice', {email:'alice@example.com'}).firestore();
  const bob = testEnv.authenticatedContext('bob', {email:'bob@example.com'}).firestore();
  const anonymous = testEnv.unauthenticatedContext().firestore();
  const aliceMonth = doc(alice, 'users/alice/meses/dezembro_2026');
  const bobMonth = doc(bob, 'users/bob/meses/dezembro_2026');

  await assertSucceeds(setDoc(aliceMonth, {salary:1000}));
  await assertSucceeds(setDoc(bobMonth, {salary:2000}));
  assert.equal((await assertSucceeds(getDoc(aliceMonth))).data().salary, 1000);
  assert.equal((await assertSucceeds(getDoc(bobMonth))).data().salary, 2000);
  await assertFails(getDoc(doc(alice, 'users/bob/meses/dezembro_2026')));
  await assertFails(setDoc(doc(alice, 'users/bob/meses/janeiro_2027'), {salary:0}));
  await assertFails(deleteDoc(doc(alice, 'users/bob/meses/dezembro_2026')));
  await assertFails(getDoc(doc(anonymous, 'users/alice/meses/dezembro_2026')));
  await assertSucceeds(deleteDoc(bobMonth));
});

test('allows anonymous reads only for authenticated safe share snapshots', async () => {
  const owner = testEnv.authenticatedContext('alice', {email:'alice@example.com'}).firestore();
  const anonymous = testEnv.unauthenticatedContext().firestore();
  const snapshot = {
    pessoa:'Ana',
    mes:'Dezembro 2026',
    geradoEm:'2026-12-04T12:00:00.000Z',
    total:100,
    pago:25,
    falta:75,
    cartoes:{Nubank:[]},
    acombinar:[]
  };
  const share = doc(owner, 'extratos/safe-share');

  await assertSucceeds(setDoc(share, snapshot));
  assert.deepEqual((await assertSucceeds(getDoc(doc(anonymous, 'extratos/safe-share')))).data(), snapshot);
  await assertFails(setDoc(doc(owner, 'extratos/extra-field'), {...snapshot, uid:'alice'}));
  await assertFails(deleteDoc(share));
});

test('allows only the bounded bilateral settlement fields in share snapshots', async () => {
  const owner = testEnv.authenticatedContext('alice', {email:'alice@example.com'}).firestore();
  const share = {
    pessoa:'Kayque',
    mes:'Dezembro 2026',
    geradoEm:'2026-12-04T12:00:00.000Z',
    total:23.96,
    pago:0,
    falta:23.96,
    cartoes:{Nubank:[]},
    acombinar:[],
    acerto:{
      principalTotal:510.38,
      principalPago:0,
      principalFalta:510.38,
      saldo:486.42,
      pagador:'principal',
      principalItens:[{nome:'Conta',valor:510.38,pago:false,origem:'fixa'}]
    }
  };

  await assertSucceeds(setDoc(doc(owner, 'extratos/settlement-share'), share));
  await assertFails(setDoc(doc(owner, 'extratos/invalid-settlement-share'), {
    ...share,
    acerto:{...share.acerto, uid:'alice'}
  }));
  await assertFails(setDoc(doc(owner, 'extratos/invalid-settlement-items'), {
    ...share,
    acerto:{...share.acerto, principalItens:'Conta'}
  }));
});
