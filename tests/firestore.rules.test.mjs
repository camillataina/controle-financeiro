import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';
import { after, before, test } from 'node:test';
import { assertFails, assertSucceeds, initializeTestEnvironment } from '@firebase/rules-unit-testing';
import { collection, deleteDoc, doc, getDoc, getDocs, query, setDoc, updateDoc, where } from 'firebase/firestore';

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

test('allows anonymous live reads and owner-only updates without changing share identity', async () => {
  const owner = testEnv.authenticatedContext('alice', {email:'alice@example.com'}).firestore();
  const otherUser = testEnv.authenticatedContext('bob', {email:'bob@example.com'}).firestore();
  const anonymous = testEnv.unauthenticatedContext().firestore();
  const liveShare = {
    pessoa:'Ana',
    mes:'Dezembro 2026',
    geradoEm:'2026-12-06T12:00:00.000Z',
    total:100,
    pago:0,
    falta:100,
    cartoes:{Nubank:[{nome:'Compra',valor:100,pago:false}]},
    acombinar:[],
    ownerUid:'alice',
    monthKey:'dezembro_2026',
    isLive:true
  };
  const share = doc(owner, 'extratos/live-share');

  await assertSucceeds(setDoc(share, liveShare));
  assert.equal((await assertSucceeds(getDoc(doc(anonymous, 'extratos/live-share')))).data().isLive, true);
  assert.equal((await assertSucceeds(getDocs(query(
    collection(owner, 'extratos'),
    where('ownerUid', '==', 'alice')
  )))).size, 1);
  await assertFails(getDocs(query(
    collection(otherUser, 'extratos'),
    where('ownerUid', '==', 'alice')
  )));
  await assertSucceeds(updateDoc(share, {
    pago:40,
    falta:60,
    cartoes:{Nubank:[{nome:'Compra',valor:100,pago:true}]}
  }));
  await assertFails(updateDoc(doc(otherUser, 'extratos/live-share'), {pago:50,falta:50}));
  await assertFails(updateDoc(share, {ownerUid:'bob'}));
  await assertFails(updateDoc(share, {monthKey:'janeiro_2027'}));
});
