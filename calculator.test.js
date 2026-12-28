const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const vm = require('node:vm');
const calc = require('./calculator');
const scenario = { mode: 'cost', amount: 100, icms: 18, cbs: 8.8, ibs: .1, margin: 35, financial: 2 };

test('financial cost is separate and preserves gain in all three modes', () => {
  const r = calc.calculate(scenario);
  assert.equal(r.financialCost, 2);
  assert.ok(r.profit >= 35);
  assert.equal(calc.round(r.cost + r.financialCost + r.profit + r.totalTaxes), r.price);
  const inverse = calc.calculate({ ...scenario, mode: 'inverse', price: r.price });
  assert.equal(inverse.profit, r.profit);
  const base = calc.calculate({ ...scenario, mode: 'base', amount: 137 });
  assert.ok(base.profit + 1e-8 >= base.cost * .35);
  assert.equal(base.financialCost, calc.round(base.cost * .02));
  assert.equal(calc.calculate({ ...scenario, financial: -1 }).ok, false);
  assert.equal(calc.calculate({ ...scenario, financial: 101 }).ok, false);
});

test('zero fee preserves previous results and monetary parsing handles grouping', () => {
  const r = calc.calculate({ ...scenario, amount: 70, margin: 20, financial: 0 });
  assert.equal(r.price, 111.56);
  assert.equal(r.profit, 14.01);
  assert.equal(calc.parse('1.000', true), 1000);
  assert.equal(calc.parse('R$ 1.000,00', true), 1000);
  assert.equal(calc.parse('8.800'), 8.8);
  assert.ok(Number.isNaN(calc.parse('1.00.0', true)));
});

test('5000 scenarios preserve target after financial and tax rounding', () => {
  for (let k = 0; k < 5000; k++) {
    const input = { ...scenario, amount: (1 + k * 37 % 100000) / 100, packaging: (k % 97) / 100, icms: k % 26, cbs: k % 11, ibs: k % 8, margin: k % 151, financial: (k % 501) / 100 };
    for (const mode of ['cost', 'base']) {
      const r = calc.calculate({ ...input, mode });
      if (!r.ok && mode === 'base') continue; // A tiny base can support no positive cent cost.
      assert.ok(r.ok);
      assert.ok(r.profit + 1e-7 >= r.totalCost * input.margin / 100);
      assert.equal(calc.round(r.cost + r.packagingCost + r.financialCost + r.profit + r.totalTaxes), r.price);
    }
  }
});

function loadInterface() {
  const html = fs.readFileSync(__dirname + '/index.html', 'utf8');
  const elements = {};
  for (const match of html.matchAll(/<[^>]*\bid="([^"]+)"[^>]*>/g)) {
    assert.ok(!elements[match[1]], 'duplicate id ' + match[1]);
    elements[match[1]] = { value: /\bvalue="([^"]*)"/.exec(match[0])?.[1] ?? '',
      textContent: '', style: {}, events: {}, classList: { toggle() {} },
      setAttribute() {}, addEventListener(type, handler) { this.events[type] = handler; }, focus() {} };
  }
  elements.basis.value = 'cost';
  const context = { window: { ApoloCalculator: calc }, document: {
    getElementById(id) { assert.ok(elements[id], 'missing DOM id ' + id); return elements[id]; },
    querySelectorAll() { return []; }
  }, setTimeout() { return 0; }, clearTimeout() {}, console };
  vm.runInNewContext(fs.readFileSync(__dirname + '/app.js', 'utf8'), context);
  return elements;
}

test('interface initializes with one real, resets defaults and allows editing inverse target', () => {
  const elements = loadInterface();
  assert.equal(elements.amount.value, '1,00');
  assert.equal(elements.packaging.value, '0,00');
  assert.match(elements['packaging-result'].textContent, /0,00/);
  assert.equal(elements.icms.value, '18');
  assert.equal(elements.cbs.value, '10,40');
  assert.equal(elements.ibs.value, '0,1');
  assert.equal(elements['promotion-minimum'], undefined);
  assert.equal(elements['examples-title'], undefined);
  assert.equal(elements.financial.value, '0');
  assert.match(elements['financial-result'].textContent, /0,00/);
  elements.amount.value = '70,00';
  elements.packaging.value = '0,70';
  elements.financial.value = '2';
  elements.margin.value = '35';
  elements['form-panel'].events.input();
  assert.match(elements['financial-result'].textContent, /1,40/);
  elements['tab-inverse'].events.click();
  assert.equal(elements.margin.disabled, false);
  elements.margin.value = '';
  elements['form-panel'].events.input();
  assert.equal(elements['valid-result'].hidden, true);
  elements.margin.value = '20';
  elements['form-panel'].events.input();
  assert.equal(elements['valid-result'].hidden, false);
  elements['reset'].events.click();
  assert.equal(elements.amount.value, '1,00');
  assert.equal(elements.packaging.value, '0,00');
  assert.equal(elements.financial.value, '0');
  assert.equal(elements.margin.value, '30');
  assert.equal(elements.cbs.value, '10,40');
  assert.equal(elements['pricing-method'].value, 'markup');
  assert.equal(elements['valid-result'].hidden, false);
});

test('alternância na interface recalcula preço, rótulos e meta na base correta', () => {
  const e = loadInterface();
  e.amount.value = '100';
  e.packaging.value = '0,40';
  for (const key of ['icms', 'cbs', 'ibs', 'financial']) e[key].value = '0';
  e.margin.value = '20';
  e['form-panel'].events.input();
  assert.match(e['price-result'].textContent, /120,48/);
  e['pricing-method'].value = 'margin';
  e['pricing-method'].events.change();
  assert.match(e['price-result'].textContent, /125,50/);
  assert.match(e['margin-label'].textContent, /sobre a venda/);
  assert.match(e['margin-result'].textContent, /20,00%/);
  assert.match(e['target-status'].textContent, /sobre a venda.*atendida/);
  e.packaging.value = '0';
  e['form-panel'].events.input();
  assert.match(e['price-result'].textContent, /125,00/);
  e['tab-inverse'].events.click();
  e.price.value = '125'; e.margin.value = '22';
  e['form-panel'].events.input();
  assert.match(e['target-status'].textContent, /não atendida/);
  e['pricing-method'].value = 'markup'; e['pricing-method'].events.change();
  assert.match(e['target-status'].textContent, /sobre o custo.*atendida/);
  e['pricing-method'].value = 'margin'; e.margin.value = '100'; e['pricing-method'].events.change();
  assert.equal(e['valid-result'].hidden, true);
  e['reset'].events.click();
  assert.equal(e['pricing-method'].value, 'markup');
  assert.equal(e.margin.value, '30');
  assert.equal(e.cbs.value, '10,40');
  assert.equal(e.financial.value, '0');
  assert.equal(e['valid-result'].hidden, false);
});

test('markup de 20% e margem de 20% produzem preços diferentes para custo de 100', () => {
  const input = { mode: 'cost', amount: 100, icms: 0, cbs: 0, ibs: 0, financial: 0, margin: 20 };
  const markup = calc.calculate(input);
  const margin = calc.calculate({ ...input, pricingMethod: 'margin' });
  assert.equal(markup.price, 120);
  assert.equal(margin.price, 125);
  assert.equal(markup.actualGain, 20);
  assert.equal(margin.actualMargin, 20);
  assert.equal(margin.actualGain, 25);
  assert.equal(markup.pricingMethod, 'markup');
  assert.equal(margin.targetMet, true);
  assert.equal(calc.calculate({ ...input, pricingMethod: 'margin', financial: 2 }).price, 127.5);
  assert.equal(calc.calculate({ ...input, pricingMethod: 'margin', icms: 20 }).price, 166.67);
});

test('base fixa calcula o custo máximo compatível com a margem e com o financeiro arredondado', () => {
  const input = { mode: 'base', amount: 125, icms: 0, cbs: 0, ibs: 0, financial: 0, margin: 20, pricingMethod: 'margin' };
  const result = calc.calculate(input);
  assert.equal(result.price, 125);
  assert.equal(result.cost, 100);
  assert.equal(result.profit, 25);
  assert.equal(result.actualMargin, 20);
  const fractional = calc.calculate({ ...input, amount: 126.87, financial: 1, margin: 20.002 });
  assert.equal(fractional.cost, 100.49);
  assert.ok(fractional.profit >= fractional.price * .20002 - 1e-8);
  const nextCost = calc.round(fractional.cost + .01);
  assert.ok(fractional.net - nextCost - calc.round(nextCost * .01) < fractional.price * .20002);
});

test('embalagem integra os dois métodos e preserva a base da taxa financeira', () => {
  const input = { mode: 'cost', amount: 100, packaging: .4, icms: 0, cbs: 0, ibs: 0, financial: 2, margin: 20 };
  for (const [pricingMethod, price] of [['markup', 122.48], ['margin', 128]]) {
    const result = calc.calculate({ ...input, pricingMethod });
    assert.equal(result.price, price);
    assert.equal(result.cost, 100);
    assert.equal(result.packagingCost, .4);
    assert.equal(result.totalCost, 100.4);
    assert.equal(result.financialCost, 2);
    assert.equal(result.breakEven, 102.4);
    const base = calc.calculate({ ...input, pricingMethod, mode: 'base', amount: price });
    assert.equal(base.cost, 100);
    const inverse = calc.calculate({ ...input, pricingMethod, mode: 'inverse', price });
    assert.equal(inverse.profit, result.profit);
    assert.equal(inverse.targetMet, true);
  }
  for (const packaging of [-.01, NaN, Infinity, 1e9 + 1]) {
    assert.ok(calc.calculate({ ...input, packaging }).errors.packaging);
  }
});

test('análise inversa compara a base escolhida e continua definida com custo zero', () => {
  const input = { mode: 'inverse', amount: 100, price: 125, icms: 0, cbs: 0, ibs: 0, financial: 0, margin: 22 };
  assert.equal(calc.calculate(input).targetMet, true);
  assert.equal(calc.calculate({ ...input, pricingMethod: 'margin' }).targetMet, false);
  assert.equal(calc.calculate({ ...input, amount: 0 }).targetActual, null);
  assert.equal(calc.calculate({ ...input, amount: 0, pricingMethod: 'margin' }).targetActual, 100);
});

test('limites da margem impedem divisão por zero e não restringem markup acima de 100%', () => {
  const input = { mode: 'cost', amount: 100, icms: 18, cbs: 10.4, ibs: .1, financial: 0, margin: 30, pricingMethod: 'margin' };
  for (const margin of [100, 101, -1, NaN, Infinity, 99]) assert.equal(calc.calculate({ ...input, margin }).ok, false);
  assert.equal(calc.calculate({ ...input, icms: 20, cbs: 0, ibs: 0, margin: 80 }).ok, false);
  assert.equal(calc.calculate({ ...input, pricingMethod: 'markup', margin: 150 }).ok, true);
  assert.equal(calc.calculate({ ...input, pricingMethod: 'desconhecido' }).ok, false);
  assert.equal(calc.calculate({ ...input, mode: 'base', amount: .01, margin: 50 }).ok, false);
});

test('5000 cenários de margem preservam a meta, conciliação e análise inversa', () => {
  for (let k = 0; k < 5000; k++) {
    const input = { mode: 'cost', pricingMethod: 'margin', amount: (1 + k * 37 % 100000) / 100,
      packaging: (k % 97) / 100, icms: k % 26, cbs: k % 21, ibs: k % 11, margin: k % 55, financial: (k % 1001) / 100 };
    for (const mode of ['cost', 'base']) {
      const result = calc.calculate({ ...input, mode });
      if (!result.ok && mode === 'base') continue;
      assert.ok(result.ok, JSON.stringify(input));
      assert.ok(result.profit + 1e-7 >= result.price * input.margin / 100);
      assert.equal(calc.round(result.cost + result.packagingCost + result.financialCost + result.profit + result.totalTaxes), result.price);
      const inverse = calc.calculate({ ...input, mode: 'inverse', amount: result.cost, price: result.price });
      assert.equal(inverse.profit, result.profit);
      assert.equal(inverse.targetMet, true);
    }
  }
});
