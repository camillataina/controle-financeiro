import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';
import { test } from 'node:test';
import vm from 'node:vm';

const html = await readFile(new URL('../index.html', import.meta.url), 'utf8');
const appSource = await readFile(new URL('../src/main.jsx', import.meta.url), 'utf8');

function runExtractedFunction(startText, endText, context = {}) {
  const start = html.indexOf(startText);
  const end = html.indexOf(endText, start);
  assert.notEqual(start, -1, `Could not find ${startText}`);
  assert.notEqual(end, -1, `Could not find ${endText}`);
  vm.createContext(context);
  vm.runInContext(html.slice(start, end), context);
  return context;
}

function addInstallmentHelpers(context) {
  const start = html.indexOf('function installmentOf(item) {');
  const end = html.indexOf('function mkItem(', start);
  assert.notEqual(start, -1);
  assert.notEqual(end, -1);
  vm.runInContext(html.slice(start, end), context);
  return context;
}

test('advances installments and keeps recurring fixed expenses', () => {
  let id = 0;
  const context = runExtractedFunction('function advanceMonth(data) {', 'const PT_MONTHS =', {
    uid: () => String(++id)
  });
  addInstallmentHelpers(context);
  const december = {
    fixas: [{id:'fixed',name:'Internet',val:20}],
    credito: [{id:'installment',name:'Compra 1/3',val:10}],
    debito: [],
    celebrart: [],
    pessoas: {},
    cartoes: {}
  };

  const january = context.advanceMonth(december);
  const february = context.advanceMonth(january);
  const march = context.advanceMonth(february);

  assert.equal(january.fixas[0].name, 'Internet');
  assert.equal(february.fixas[0].name, 'Internet');
  assert.equal(january.credito[0].name, 'Compra 2/3');
  assert.equal(february.credito[0].name, 'Compra 3/3');
  assert.equal(march.credito.length, 0);
});

test('propagates new installments and fixed expenses to every existing future month', () => {
  let id = 0;
  const state = {};
  for (let month = 0; month < 5; month++) {
    state[String(month)] = {fixas:[],credito:[],debito:[],celebrart:[],pessoas:{}};
  }
  const context = runExtractedFunction(
    'function propagateNewItem(item, section, pessoa, previousItem) {',
    'function repairCurrentForecasts()',
    {STATE:state,CUR:'0',uid:()=>`new-${++id}`,monthOffset:key=>Number(key)}
  );
  addInstallmentHelpers(context);

  context.propagateNewItem(
    {id:'installment',_seriesId:'series-1',name:'Sofá 1/3',val:100,cartao:'Banco'},
    'credito',
    null
  );
  context.propagateNewItem(
    {id:'fixed',_seriesId:'series-2',name:'Internet',val:50,cartao:''},
    'fixa',
    null
  );

  assert.deepEqual(state['1'].credito.map(item=>item.name), ['Sofá 2/3']);
  assert.deepEqual(state['2'].credito.map(item=>item.name), ['Sofá 3/3']);
  assert.equal(state['3'].credito.length, 0);
  assert.deepEqual(state['4'].fixas.map(item=>item.name), ['Internet']);
});

test('backfills missing installments and removes obsolete future installments', () => {
  let id = 0;
  const state = {
    '0': {fixas:[],credito:[{id:'p',_userAdded:true,name:'Mesa 1/2',val:70,cartao:'Banco'}],debito:[],celebrart:[],pessoas:{}},
    '1': {fixas:[],credito:[],debito:[],celebrart:[],pessoas:{}},
    '2': {fixas:[],credito:[{id:'old',name:'Mesa 3/2',val:70,cartao:'Banco'}],debito:[],celebrart:[],pessoas:{}}
  };
  const context = runExtractedFunction(
    'function propagateNewItem(item, section, pessoa, previousItem) {',
    'function repairCurrentForecasts()',
    {STATE:state,CUR:'0',uid:()=>`new-${++id}`,monthOffset:key=>Number(key)}
  );
  addInstallmentHelpers(context);
  const repaired = context.propagateNewItem(state['0'].credito[0], 'credito', null);

  assert.equal(repaired, true);
  assert.deepEqual(state['1'].credito.map(item=>item.name), ['Mesa 2/2']);
  assert.equal(state['2'].credito.length, 0);
});

test('uses structured installment fields as the source of truth', () => {
  let id = 0;
  const context = runExtractedFunction(
    'function advanceMonth(data) {',
    'const PT_MONTHS =',
    {uid:()=>`next-${++id}`}
  );
  addInstallmentHelpers(context);
  const january = context.advanceMonth({
    fixas:[],
    credito:[{id:'p',name:'Sofá 1/5',val:100,parcelaAtual:2,parcelaTotal:3,mesInicio:'janeiro_2026'}],
    debito:[],
    celebrart:[],
    pessoas:{},
    cartoes:{}
  });

  assert.equal(january.credito[0].name, 'Sofá 3/3');
  assert.equal(january.credito[0].parcelaAtual, 3);
  assert.equal(january.credito[0].parcelaTotal, 3);
  assert.equal(january.credito[0].mesInicio, 'janeiro_2026');
});

test('propagates structured installments even when the description has no X/Y suffix', () => {
  let id = 0;
  const state = {
    '0': {fixas:[],credito:[],debito:[],celebrart:[],pessoas:{}},
    '1': {fixas:[],credito:[],debito:[],celebrart:[],pessoas:{}},
    '2': {fixas:[],credito:[],debito:[],celebrart:[],pessoas:{}}
  };
  const context = runExtractedFunction(
    'function propagateNewItem(item, section, pessoa, previousItem) {',
    'function repairCurrentForecasts()',
    {STATE:state,CUR:'0',uid:()=>`new-${++id}`,monthOffset:key=>Number(key)}
  );
  addInstallmentHelpers(context);

  context.propagateNewItem({
    id:'purchase',_seriesId:'series-purchase',name:'Sofá',val:100,cartao:'Banco',
    parcelaAtual:1,parcelaTotal:3,mesInicio:'janeiro_2026'
  }, 'credito', null);

  assert.equal(state['1'].credito[0].name, 'Sofá 2/3');
  assert.equal(state['1'].credito[0].parcelaAtual, 2);
  assert.equal(state['2'].credito[0].parcelaAtual, 3);
  assert.equal(state['2'].credito[0].mesInicio, 'janeiro_2026');
});

test('removes undefined fields from nested Firestore data while preserving nulls', () => {
  const context = runExtractedFunction(
    'function firestoreSafeData(value) {',
    'function saveData(immediate) {'
  );
  const source = {
    credito: [{name:'Compra',categoria:undefined,extra:{valor:undefined,nota:null}}],
    fixas: [undefined]
  };
  const safe = context.firestoreSafeData(source);

  assert.deepEqual(JSON.parse(JSON.stringify(safe)), {
    credito: [{name:'Compra',extra:{nota:null}}],
    fixas: [null]
  });
  assert.equal(source.credito[0].categoria, undefined);
});

test('waits for the initial verification send before handling signup auth changes', () => {
  const start = appSource.indexOf('function shouldHandleAuthState(');
  const end = appSource.indexOf('\n}', start) + 2;
  assert.notEqual(start, -1);
  assert.ok(end > start);
  const context = {};
  vm.createContext(context);
  vm.runInContext(appSource.slice(start, end), context);

  assert.equal(context.shouldHandleAuthState({uid:'new-user'}, {uid:'new-user'}, true), false);
  assert.equal(context.shouldHandleAuthState({uid:'old-user'}, null, false), false);
  assert.equal(context.shouldHandleAuthState(null, null, false), true);
});

test('migrates legacy installment labels into canonical fields and infers the start month', () => {
  const context = runExtractedFunction(
    'function monthKey(year, month) {',
    '// Base month = current real month',
    {PT_MONTHS:['janeiro','fevereiro','março','abril','maio','junho','julho','agosto','setembro','outubro','novembro','dezembro']}
  );
  const helperStart = html.indexOf('function installmentOf(item) {');
  const helperEnd = html.indexOf('function mkItem(', helperStart);
  vm.runInContext(html.slice(helperStart, helperEnd), context);
  const migrationStart = html.indexOf('function canonicalizeInstallments(data, monthKey) {');
  const migrationEnd = html.indexOf('function advanceMonth(data) {', migrationStart);
  vm.runInContext(html.slice(migrationStart, migrationEnd), context);
  const data = {
    fixas:[],
    credito:[{id:'legacy',name:'Notebook 2/6',val:250}],
    debito:[],
    celebrart:[],
    pessoas:{}
  };

  assert.equal(context.canonicalizeInstallments(data, 'janeiro_2026'), true);
  assert.equal(data.credito[0].parcelaAtual, 2);
  assert.equal(data.credito[0].parcelaTotal, 6);
  assert.equal(data.credito[0].mesInicio, 'dezembro_2025');
  assert.equal(context.canonicalizeInstallments(data, 'janeiro_2026'), false);
});

test('groups fixed, card, and debit expenses by category without counting reimbursements', () => {
  const context = runExtractedFunction(
    'const EXPENSE_CATEGORIES = [',
    'function canonicalizeInstallments(data, monthKey) {'
  );
  const totals = context.expenseCategoryTotals({
    fixas:[{val:100,categoria:'Moradia'},{val:40}],
    credito:[{val:60,categoria:'Alimentação'}],
    debito:[{val:15,categoria:'Alimentação'},{val:10,categoria:'Categoria removida'}],
    pessoas:{Ana:{items:[{val:500,categoria:'Moradia'}]}},
    celebrart:[{val:300,categoria:'Moradia'}]
  });

  assert.deepEqual(JSON.parse(JSON.stringify(totals)), [
    ['Moradia',100],
    ['Alimentação',75],
    ['Outros',50]
  ]);
});

test('migrates uncategorized expenses to Outros', () => {
  const context = runExtractedFunction(
    'const EXPENSE_CATEGORIES = [',
    'function canonicalizeInstallments(data, monthKey) {'
  );
  const data = {
    fixas:[{val:50}],
    credito:[{val:30,categoria:'Categoria inválida'},{val:20,categoria:'Vestuário'}],
    debito:[{val:10,categoria:'Transporte'}]
  };

  assert.equal(context.canonicalizeExpenseCategories(data), true);
  assert.equal(data.fixas[0].categoria, 'Outros');
  assert.equal(data.credito[0].categoria, 'Outros');
  assert.equal(data.credito[1].categoria, 'Vestuário');
  assert.equal(data.debito[0].categoria, 'Transporte');
  assert.equal(context.canonicalizeExpenseCategories(data), false);
});

test('calculates the monthly card invoice across all expense groups', () => {
  const context = runExtractedFunction(
    'function cartaoKey(c) {',
    '// Calculates total committed limit per cartao:',
    {celebrartItems:data=>data.celebrart||[]}
  );
  const invoice = context.calcFaturas({
    cartoes:{Nubank:{}},
    fixas:[{cartao:'Nubank dia 16',val:15}],
    credito:[{cartao:'Nubank dia 16',val:20}],
    celebrart:[{cartao:'Nubank dia 16',val:25}],
    pessoas:{Ana:{items:[{cartao:'Nubank dia 16',val:40}]}}
  });

  assert.equal(invoice.Nubank, 100);
});

test('shows Celebr’art only to its authorized email address', () => {
  const context = runExtractedFunction(
    "const CELEBRART_EMAIL = 'camilataina30@gmail.com';",
    'function prepareUserSession(user) {',
    {window:{_userEmail:'CamilaTaina30@gmail.com'}}
  );

  assert.equal(context.canAccessCelebrart(), true);
  context.window._userEmail = 'friend@example.com';
  assert.equal(context.canAccessCelebrart(), false);
});

test('shows the Celebr’art help topic only to its authorized email address', () => {
  const renderHelp = email => {
    const help = {innerHTML:''};
    const context = runExtractedFunction(
      "const CELEBRART_EMAIL = 'camilataina30@gmail.com';",
      'function prepareUserSession(user) {',
      {
        window:{_userEmail:email},
        document:{getElementById:()=>help}
      }
    );
    const start = html.indexOf('function renderAjuda() {');
    const end = html.indexOf('function renderResumo() {', start);
    assert.notEqual(start, -1);
    assert.notEqual(end, -1);
    vm.runInContext(html.slice(start, end), context);
    context.renderAjuda();
    return help.innerHTML;
  };

  assert.match(renderHelp('camilataina30@gmail.com'), /<summary> Celebr'art<\/summary>/);
  assert.doesNotMatch(renderHelp('friend@example.com'), /Celebr'art/);
});

test('excludes Celebr’art from invoice totals for every other account', () => {
  const context = runExtractedFunction(
    "const CELEBRART_EMAIL = 'camilataina30@gmail.com';",
    'function prepareUserSession(user) {',
    {window:{_userEmail:'friend@example.com'}}
  );
  const calcStart = html.indexOf('function cartaoKey(c) {');
  const calcEnd = html.indexOf('// Calculates total committed limit per cartao:', calcStart);
  vm.runInContext(html.slice(calcStart, calcEnd), context);
  const data = {
    cartoes:{Nubank:{}},
    fixas:[{cartao:'Nubank',val:15}],
    credito:[{cartao:'Nubank',val:20}],
    celebrart:[{cartao:'Nubank',val:25}],
    pessoas:{Ana:{items:[{cartao:'Nubank',val:40}]}}
  };

  assert.equal(context.calcFaturas(data).Nubank, 75);
  context.window._userEmail = 'camilataina30@gmail.com';
  assert.equal(context.calcFaturas(data).Nubank, 100);
});

test('builds a shared statement with the net settlement between the principal and the person', () => {
  const context = runExtractedFunction(
    'function buildExtratoData(nome, d, monthKey = CUR) {',
    'async function gerarLinkCompartilhamento',
    {
      CUR:'dezembro_2026',
      CARTAO_DIA:{},
      parseMonthKey:()=>({year:2026,month:12}),
      monthLabel:()=> 'Dezembro 2026',
      cartaoKey:card=>/nubank|santander|mercado pago|picpay|renner|riachuelo|will|cea/i.test(card||'') ? 'real' : '',
      sumCartao:items=>items.reduce((sum,item)=>sum+(/nubank|santander|mercado pago|picpay|renner|riachuelo|will|cea/i.test(item.cartao||'') ? item.val : 0),0)
    }
  );
  const share = context.buildExtratoData('Kayque', {
    pessoas:{Kayque:{items:[{name:'Compra',val:23.96,cartao:'Nubank'}],pagoPessoa:0}},
    fixas:[{name:'Conta',val:510.38,cartao:'Kayque'}],
    credito:[],
  });

  assert.equal(share.falta, 23.96);
  assert.equal(share.acerto.principalTotal, 510.38);
  assert.equal(share.acerto.principalFalta, 510.38);
  assert.equal(share.acerto.saldo, 486.42);
  assert.equal(share.acerto.pagador, 'principal');
  assert.deepEqual(JSON.parse(JSON.stringify(share.acerto.principalItens)), [
    {nome:'Conta',valor:510.38,pago:false,origem:'fixa'}
  ]);
});

test('compensates paid items and marks mutual debts as settled in the shared statement', () => {
  const context = runExtractedFunction(
    'function buildExtratoData(nome, d, monthKey = CUR) {',
    'async function gerarLinkCompartilhamento',
    {
      CUR:'dezembro_2026',
      CARTAO_DIA:{},
      parseMonthKey:()=>({year:2026,month:12}),
      monthLabel:()=> 'Dezembro 2026',
      cartaoKey:card=>/nubank|santander|mercado pago|picpay|renner|riachuelo|will|cea/i.test(card||'') ? 'real' : '',
      sumCartao:items=>items.reduce((sum,item)=>sum+(/nubank|santander|mercado pago|picpay|renner|riachuelo|will|cea/i.test(item.cartao||'') ? item.val : 0),0)
    }
  );
  const share = context.buildExtratoData('Kayque', {
    pessoas:{Kayque:{items:[{name:'Compra',val:40,cartao:'Nubank'}],pagoPessoa:10}},
    fixas:[{name:'Conta',val:20,cartao:'Kayque',pago:true}],
    credito:[{name:'Outra conta',val:10,cartao:'Kayque'}],
  });

  assert.equal(share.acerto.principalTotal, 30);
  assert.equal(share.acerto.principalPago, 20);
  assert.equal(share.acerto.principalFalta, 10);
  assert.equal(share.acerto.saldo, -20);
  assert.equal(share.acerto.pagador, 'pessoa');
  assert.deepEqual(JSON.parse(JSON.stringify(share.acerto.principalItens)), [
    {nome:'Conta',valor:20,pago:true,origem:'fixa'},
    {nome:'Outra conta',valor:10,pago:false,origem:'credito'}
  ]);
});

test('refreshes only live statements owned by the user after month data is saved', async () => {
  const updated = [];
  const shares = [
    {ownerUid:'alice',monthKey:'dezembro_2026',pessoa:'Ana'},
    {ownerUid:'alice',monthKey:'janeiro_2027',pessoa:'Bob'},
    {ownerUid:'alice',monthKey:'dezembro_2026',pessoa:'Removida'},
    {ownerUid:'bob',monthKey:'dezembro_2026',pessoa:'Ana'}
  ];
  let queriedOwner;
  const context = runExtractedFunction(
    'async function syncLiveExtratos(userId) {',
    'async function gerarLinkCompartilhamento',
    {
      window:{
        _db:{
          collection:name=>{
            assert.equal(name,'extratos');
            return {
              where:(field,operator,value)=>{
                assert.equal(field,'ownerUid');
                assert.equal(operator,'==');
                queriedOwner = value;
                return {
                  get:async()=>({
                    forEach:callback=>shares.forEach((share,index)=>callback({
                      data:()=>share,
                      ref:{update:async data=>updated.push({index,data})}
                    }))
                  })
                };
              }
            };
          }
        }
      },
      STATE:{
        dezembro_2026:{pessoas:{Ana:{pagoPessoa:25}}},
        janeiro_2027:{pessoas:{Bob:{pagoPessoa:50}}}
      },
      buildExtratoData:(pessoa,data,monthKey)=>({
        pessoa,
        mes:monthKey,
        pago:data.pessoas[pessoa].pagoPessoa,
        isLive:true
      })
    }
  );

  await context.syncLiveExtratos('alice');

  assert.equal(queriedOwner,'alice');
  assert.deepEqual(JSON.parse(JSON.stringify(updated)), [
    {index:0,data:{pessoa:'Ana',mes:'dezembro_2026',pago:25,isLive:true,ownerUid:'alice',monthKey:'dezembro_2026'}},
    {index:1,data:{pessoa:'Bob',mes:'janeiro_2027',pago:50,isLive:true,ownerUid:'alice',monthKey:'janeiro_2027'}}
  ]);
});

test('subscribes to live statement changes and renders updated values', async () => {
  let onUpdate;
  const rendered = [];
  const share = {pessoa:'Ana',isLive:true,ownerUid:'alice',monthKey:'dezembro_2026',pago:0};
  const elements = {
    'login-screen':{style:{}},
    app:{style:{}},
    'extrato-view':{style:{}},
    'extrato-loading':{style:{}},
    'extrato-content':{style:{}}
  };
  const context = runExtractedFunction(
    'async function checkExtratoParam() {',
    'function renderExtratoPublico(mesDataOrLegacy, pessoa, mes, uid) {',
    {
      window:{
        location:{search:'?extrato=live-share'},
        _db:{
          collection:()=>({
            doc:()=>({
              get:async()=>({exists:true,data:()=>share}),
              onSnapshot:callback=>{
                onUpdate = callback;
                return ()=>{};
              }
            })
          })
        }
      },
      URLSearchParams,
      atob:value=>Buffer.from(value,'base64').toString('binary'),
      document:{getElementById:id=>elements[id]},
      renderExtratoPublico:data=>rendered.push(data)
    }
  );

  assert.equal(await context.checkExtratoParam(),true);
  onUpdate({exists:true,data:()=>({...share,pago:25})});

  assert.equal(rendered.length,2);
  assert.equal(rendered[0].pago,0);
  assert.equal(rendered[1].pago,25);
});

test('renders both detailed debts and the net result safely in the public statement', () => {
  const loading = {style:{}};
  const content = {style:{}};
  const context = runExtractedFunction(
    'function renderExtratoPublico(mesDataOrLegacy, pessoa, mes, uid) {',
    'window.gerarLinkCompartilhamento = gerarLinkCompartilhamento;',
    {
      document:{
        getElementById:id=>id==='extrato-loading'?loading:content
      }
    }
  );
  context.renderExtratoPublico({
    pessoa:'Kayque',
    mes:'Dezembro 2026',
    geradoEm:'2026-12-06T12:00:00.000Z',
    isLive:true,
    total:23.96,
    pago:0,
    falta:23.96,
    cartoes:{Nubank:[{
      nome:'Compra <script>alert(1)</script>',
      valor:23.96,
      cartao:'Nubank',
      dia:16,
      pago:false
    }]},
    acerto:{
      principalTotal:510.38,
      principalPago:0,
      principalFalta:510.38,
      saldo:486.42,
      pagador:'principal',
      principalItens:[{
        nome:'Conta <img src=x onerror=alert(1)>',
        valor:510.38,
        pago:false,
        origem:'fixa'
      }]
    },
    acombinar:[]
  }, null, null, null);
  const html = content.innerHTML;

  assert.match(html, /Situação do pagamento: você deve à pessoa principal/);
  assert.match(html, /Detalhamento: a pessoa principal deve a você/);
  assert.match(html, /Detalhamento: você deve à pessoa principal/);
  assert.match(html, /A pessoa principal paga você R\$ 486,42/);
  assert.match(html, /Ao vivo/);
  assert.match(html, /&lt;img src=x onerror=alert\(1\)&gt;/);
  assert.doesNotMatch(html, /<img src=x/);
});
