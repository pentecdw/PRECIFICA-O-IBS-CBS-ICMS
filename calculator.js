(function (root) {
  'use strict';
  const MAX_AMOUNT = 1000000000;
  const round = n => Math.round((n + Number.EPSILON) * 100) / 100;
  const ceil = n => Math.ceil(n * 100 - 1e-7) / 100;
  const floor = n => Math.floor(n * 100 + 1e-7) / 100;
  function parse(value, monetary = false) {
    if (typeof value === 'number') return Number.isFinite(value) ? value : NaN;
    let s = String(value).trim().replace(/^R\$\s*/, '').replace(/\s/g, '');
    if (!s || !/^-?[\d.,]+$/.test(s)) return NaN;
    if (s.includes(',')) {
      if (!/^-?(?:\d+|\d{1,3}(?:\.\d{3})+),\d+$/.test(s)) return NaN;
      s = s.replace(/\./g, '').replace(',', '.');
    } else if ((s.match(/\./g) || []).length > 1 || (monetary && /^-?\d{1,3}(?:\.\d{3})+$/.test(s))) {
      if (!/^-?\d{1,3}(?:\.\d{3})+$/.test(s)) return NaN;
      s = s.replace(/\./g, '');
    } else if (!/^-?\d+(?:\.\d+)?$/.test(s)) return NaN;
    return Number(s);
  }
  function validate(input) {
    const errors = {};
    const pricingMethod = input.pricingMethod ?? 'markup';
    if (!['markup', 'margin'].includes(pricingMethod)) errors.pricingMethod = 'Escolha markup sobre o custo ou margem sobre a venda.';
    if (!['cost', 'base', 'inverse'].includes(input.mode)) errors.mode = 'Escolha um modo de cálculo válido.';
    for (const [key, name] of [['icms', 'ICMS'], ['cbs', 'CBS'], ['ibs', 'IBS']]) {
      if (!Number.isFinite(input[key]) || input[key] < 0 || input[key] > 100 || (key === 'icms' && input[key] === 100))
        errors[key] = `${name}: informe uma alíquota entre 0% e ${key === 'icms' ? 'menos de 100%' : '100%'}.`;
    }
    if (!Number.isFinite(input.margin) || input.margin < 0) errors.margin = 'Informe um percentual maior ou igual a 0%.';
    else if (pricingMethod === 'margin' && input.margin >= 100) errors.margin = 'A margem sobre a venda deve ser menor que 100%.';
    if (input.financial !== undefined && (!Number.isFinite(input.financial) || input.financial < 0 || input.financial > 100)) errors.financial = 'Informe uma taxa financeira entre 0% e 100% do custo líquido.';
    if (input.packaging !== undefined && (!Number.isFinite(input.packaging) || input.packaging < 0 || input.packaging > MAX_AMOUNT))
      errors.packaging = 'Informe um custo de embalagem entre R$ 0,00 e R$ 1 bilhão.';
    const amountName = input.mode === 'base' ? 'Base sem tributos' : 'Custo líquido';
    if (!Number.isFinite(input.amount) || input.amount < 0 || input.amount > MAX_AMOUNT || (input.mode !== 'inverse' && input.amount === 0))
      errors.amount = `${amountName}: informe ${input.mode === 'inverse' ? 'zero ou ' : ''}um valor positivo até R$ 1 bilhão.`;
    if (input.mode === 'inverse' && (!Number.isFinite(input.price) || input.price <= 0 || input.price > MAX_AMOUNT)) errors.price = 'Informe um preço de venda positivo até R$ 1 bilhão.';
    return errors;
  }
  function taxes(price, icms, cbs, ibs) {
    const icmsValue = round(price * icms);
    const base = (price - icmsValue) / (1 + cbs + ibs);
    const cbsValue = round(base * cbs);
    const ibsValue = round(base * ibs);
    const totalTaxes = round(icmsValue + cbsValue + ibsValue);
    const net = round(price - totalTaxes);
    return { price, icmsValue, cbsValue, ibsValue, base, totalTaxes, net };
  }
  function calculate(input) {
    const errors = validate(input);
    if (Object.keys(errors).length) return { ok: false, errors };
    // margin preserva a entrada existente; pricingMethod define a base do percentual.
    // Chamadas antigas continuam usando markup, sem mudar seus resultados.
    const pricingMethod = input.pricingMethod ?? 'markup', saleMargin = pricingMethod === 'margin';
    const i = input.icms / 100, c = input.cbs / 100, b = input.ibs / 100, m = input.margin / 100, f = (input.financial ?? 1) / 100;
    const retained = (1 - i) / (1 + c + b);
    const packagingCost = round(input.packaging ?? 0);
    const financialFor = productCost => round(productCost * f);
    const meetsTarget = (sale, productCost) => {
      const totalCost = round(productCost + packagingCost);
      const profit = round(sale.net - totalCost - financialFor(productCost));
      return profit >= m * (saleMargin ? sale.price : totalCost) - 1e-8;
    };
    let cost = round(input.amount), exactPrice, result;
    if (input.mode === 'cost') {
      if (cost <= 0) return { ok: false, errors: { amount: 'Informe um custo de pelo menos R$ 0,01.' } };
      if (saleMargin && retained <= m) return { ok: false, errors: { margin: 'Essa margem não cabe no preço com as alíquotas informadas. Reduza a margem ou revise os tributos.' } };
      const totalCost = round(cost + packagingCost);
      exactPrice = saleMargin
        ? (totalCost + financialFor(cost)) / (retained - m)
        : (totalCost * (1 + m) + financialFor(cost)) / retained;
      if (!Number.isFinite(exactPrice) || exactPrice > MAX_AMOUNT) return { ok: false, errors: { margin: 'O preço calculado excede R$ 1 bilhão. Reduza o custo ou o ganho desejado.' } };
      let price = ceil(exactPrice);
      for (let attempt = 0; attempt < 10000; attempt++) {
        result = taxes(price, i, c, b);
        if (meetsTarget(result, cost)) break;
        if (attempt === 9999 || price + .01 > MAX_AMOUNT) return { ok: false, errors: { margin: 'Não foi possível atender à meta dentro dos limites de preço e arredondamento. Revise os valores.' } };
        price = round(price + .01);
      }
    } else if (input.mode === 'base') {
      exactPrice = input.amount / retained;
      if (!Number.isFinite(exactPrice) || exactPrice > MAX_AMOUNT) return { ok: false, errors: { amount: 'A base gera um preço acima de R$ 1 bilhão. Reduza o valor.' } };
      result = taxes(round(exactPrice), i, c, b);
      if (result.price <= 0) return { ok: false, errors: { amount: 'Informe uma base que gere pelo menos R$ 0,01 de venda.' } };
      cost = Math.max(0, saleMargin
        ? floor((result.net - packagingCost - m * result.price) / (1 + f))
        : floor((result.net - packagingCost * (1 + m)) / (1 + m + f)));
      while (cost > 0 && !meetsTarget(result, cost)) cost = round(cost - .01);
      // Confere o centavo seguinte para recuperar diferenças do arredondamento financeiro.
      let nextCost = round(cost + .01);
      while (nextCost <= MAX_AMOUNT && meetsTarget(result, nextCost)) {
        cost = nextCost;
        nextCost = round(cost + .01);
      }
      if (cost <= 0) return { ok: false, errors: { margin: 'Esta base não comporta um custo de pelo menos R$ 0,01 para a meta escolhida.' } };
    } else {
      exactPrice = round(input.price);
      if (exactPrice <= 0) return { ok: false, errors: { price: 'Informe um preço de pelo menos R$ 0,01.' } };
      result = taxes(exactPrice, i, c, b);
    }
    const totalCost = round(cost + packagingCost);
    const financialCost = financialFor(cost);
    const profit = round(result.net - totalCost - financialCost);
    const actualMargin = profit / result.price * 100, actualGain = totalCost > 0 ? profit / totalCost * 100 : null;
    const targetActual = saleMargin ? actualMargin : actualGain;
    return { ok: true, ...result, cost, packagingCost, totalCost, financialCost, financialRate: input.financial ?? 1, profit, actualMargin, actualGain,
      pricingMethod, targetActual, targetMet: targetActual !== null && targetActual + 1e-9 >= input.margin,
      taxBurden: result.totalTaxes / result.price * 100, retained, exactPrice,
      breakEven: (totalCost + financialCost) / retained, target: input.margin, mode: input.mode,
      inputBase: input.mode === 'base' ? input.amount : null };
  }
  const api = { calculate, parse, round, taxes, validate };
  if (typeof module !== 'undefined' && module.exports) module.exports = api;
  root.ApoloCalculator = api;
})(typeof window !== 'undefined' ? window : globalThis);
