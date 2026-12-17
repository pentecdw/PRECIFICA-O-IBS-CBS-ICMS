(function () {
  'use strict';
  const $ = id => document.getElementById(id);
  const calc = window.ApoloCalculator;
  const money = value => value.toLocaleString('pt-BR', { style: 'currency', currency: 'BRL' });
  const percent = value => value.toLocaleString('pt-BR', { minimumFractionDigits: 2, maximumFractionDigits: 2 }) + '%';
  const decimal = (value, digits = 2) => value.toLocaleString('pt-BR', { minimumFractionDigits: digits, maximumFractionDigits: digits });
  const defaultValues = Object.fromEntries(['amount', 'packaging', 'price', 'icms', 'cbs', 'ibs', 'margin', 'financial'].map(key => [key, $(key).value]));
  let tab = 'forward';
  let lastResult;
  let announceTimer;
  const setText = (id, value) => { $(id).textContent = value; };
  function currentInput() {
    return { mode: tab === 'inverse' ? 'inverse' : $('basis').value, pricingMethod: $('pricing-method').value || 'markup',
      amount: calc.parse($('amount').value, true), packaging: calc.parse($('packaging').value, true), price: calc.parse($('price').value, true),
      icms: calc.parse($('icms').value), cbs: calc.parse($('cbs').value), ibs: calc.parse($('ibs').value), margin: calc.parse($('margin').value), financial: calc.parse($('financial').value) };
  }
  function reflectMode() {
    const isInverse = tab === 'inverse';
    const isBase = !isInverse && $('basis').value === 'base';
    const saleMargin = $('pricing-method').value === 'margin';
    $('margin').disabled = false;
    $('basis-field').hidden = isInverse;
    $('price-field').hidden = !isInverse;
    $('price').disabled = !isInverse;
    $('basis').disabled = isInverse;
    setText('amount-label', isBase ? 'Base sem tributos' : 'Custo líquido');
    setText('amount-help', isBase ? 'Valor antes de ICMS, CBS e IBS. A meta escolhida define o custo líquido máximo que esta venda pode suportar.' : 'Aquisição menos créditos recuperáveis. Se o ERP já descontou os créditos, use o custo líquido informado.');
    setText('margin-label', saleMargin ? (isInverse ? 'Meta de margem sobre a venda' : 'Margem desejada sobre a venda') : (isInverse ? 'Meta de markup sobre o custo' : 'Markup desejado sobre o custo'));
    setText('margin-help', saleMargin
      ? 'Sobra dividida pelo preço de venda.'
      : 'Sobra dividida pela soma do custo líquido e da embalagem.');
    $('form-panel').setAttribute('aria-labelledby', isInverse ? 'tab-inverse' : 'tab-forward');
    for (const name of ['forward', 'inverse']) {
      const selected = name === tab;
      $('tab-' + name).setAttribute('aria-selected', String(selected));
      $('tab-' + name).tabIndex = selected ? 0 : -1;
      $('tab-' + name).classList.toggle('active', selected);
    }
  }
  function render() {
    reflectMode();
    const input = currentInput();
    const r = calc.calculate(input);
    lastResult = r;
    const methodError = r.ok ? '' : r.errors.pricingMethod || '';
    $('pricing-method').setAttribute('aria-invalid', String(Boolean(methodError)));
    $('pricing-method-error').hidden = !methodError;
    setText('pricing-method-error', methodError);
    for (const key of Object.keys(defaultValues)) {
      const message = r.ok ? '' : r.errors[key] || '';
      $(key).setAttribute('aria-invalid', String(!!message));
      $(key + '-error').hidden = !message;
      setText(key + '-error', message);
    }
    $('invalid').hidden = r.ok;
    $('valid-result').hidden = !r.ok;
    clearTimeout(announceTimer);
    if (!r.ok) {
      setText('invalid-message', Object.values(r.errors).join(' '));
      setText('formula-live', 'Revise os valores da simulação para ver a memória de cálculo.');
      announceTimer = setTimeout(() => setText('live-result', 'Revise os valores. ' + Object.values(r.errors).join(' ')), 600);
      return r;
    }
    setText('result-title', input.mode === 'inverse' ? 'Preço de venda informado' : 'Preço de venda sugerido');
    setText('price-result', money(r.price));
    setText('price-caption', 'Preço com ICMS, CBS e IBS');
    setText('mode-caption', input.mode === 'base' ? 'A partir da base' : input.mode === 'inverse' ? 'Análise da venda' : 'A partir do custo');
    setText('profit-label', input.mode === 'base' ? 'Sobra no custo máximo' : 'Sobra após custo, tributos e financeiro');
    setText('profit-result', money(r.profit));
    setText('cost-caption', 'Custo com embalagem: ' + money(r.totalCost));
    const gainText = r.actualGain === null ? 'Não definido (custo zero)' : percent(r.actualGain);
    const gainDetailed = r.actualGain === null ? 'Não definido (custo zero)' : decimal(r.actualGain, 4) + '%';
    const saleMargin = r.pricingMethod === 'margin';
    setText('result-method-label', saleMargin ? 'Margem sobre a venda' : 'Índice sobre o custo');
    setText('margin-result', saleMargin ? percent(r.actualMargin) : r.totalCost > 0 ? decimal(1 + r.actualGain / 100, 4) : 'Não definido (custo zero)');
    setText('cost-margin-result', 'Markup sobre o custo: ' + gainText);
    setText('sale-margin-result', 'Margem sobre a venda: ' + percent(r.actualMargin));
    const met = r.targetMet;
    setText('target-status', r.targetActual === null ? 'Não é possível comparar a meta com custo zero.' : r.profit < 0 ? 'Venda com prejuízo de ' + money(-r.profit) : 'Meta ' + (saleMargin ? 'sobre a venda' : 'sobre o custo') + ' de ' + percent(r.target) + (met ? ' atendida' : ' não atendida'));
    $('profit-result').classList.toggle('negative', r.profit < 0);
    $('margin-result').classList.toggle('negative', r.targetActual !== null && r.targetActual < 0);
    setText('burden-result', percent(r.taxBurden) + ' em tributos');
    $('composition-bar').hidden = r.profit < 0;
    $('loss-note').hidden = r.profit >= 0;
    setText('loss-note', 'Custo, embalagem, tributos e financeiro excedem a venda em ' + money(-r.profit) + '.');
    const costShare = r.totalCost / r.price * 100;
    const financialShare = r.financialCost / r.price * 100;
    setText('packaging-result', money(r.packagingCost));
    setText('financial-result', money(r.financialCost));
    setText('financial-share', percent(financialShare));
    $('financial-bar').style.width = financialShare + '%';
    $('cost-bar').style.width = costShare + '%';
    $('tax-bar').style.width = r.taxBurden + '%';
    $('profit-bar').style.width = Math.max(0, r.actualMargin) + '%';
    setText('cost-share', percent(costShare));
    setText('tax-share', percent(r.taxBurden));
    setText('profit-share', percent(r.actualMargin));
    $('composition-bar').setAttribute('aria-label', `Custo e embalagem: ${money(r.totalCost)} (${percent(costShare)}). Financeiro: ${money(r.financialCost)} (${percent(financialShare)}). Tributos: ${money(r.totalTaxes)} (${percent(r.taxBurden)}). Sobra: ${money(r.profit)} (${percent(r.actualMargin)}).`);
    for (const key of ['icms', 'cbs', 'ibs']) {
      setText(key + '-base', money(key === 'icms' ? r.price : r.base));
      setText(key + '-rate', percent(input[key]));
      setText(key + '-value', money(r[key + 'Value']));
    }
    setText('tax-total', money(r.totalTaxes));
    setText('net-result', money(r.net));
    $('base-cost-note').hidden = input.mode !== 'base';
    setText('max-cost-result', money(r.cost));
    const selectedDetail = saleMargin ? `Margem sobre a venda: ${decimal(r.actualMargin, 4)}%.` : `Markup sobre o custo: ${gainDetailed}.`;
    const roundingText = input.mode === 'cost'
      ? `Preço teórico: R$ ${decimal(r.exactPrice, 4)}. Preço aplicado ajustado a centavos para atender à meta. ${selectedDetail}`
      : input.mode === 'base'
        ? `Base informada: ${money(input.amount)}. Preço teórico: R$ ${decimal(r.exactPrice, 4)}. O ajuste ao centavo pode alterar a base. ${selectedDetail}`
        : `${selectedDetail} Custo, venda e cada tributo são considerados em centavos.`;
    setText('round-note', roundingText);
    setText('formula-live', `Base CBS/IBS = (${money(r.price)} − ${money(r.icmsValue)}) ÷ (1 + ${decimal(input.cbs / 100, 4)} + ${decimal(input.ibs / 100, 4)}) = R$ ${decimal(r.base, 4)}. Sobra = ${money(r.price)} − ${money(r.icmsValue)} − ${money(r.cbsValue)} − ${money(r.ibsValue)} − ${money(r.cost)} de produto − ${money(r.packagingCost)} de embalagem − ${money(r.financialCost)} de financeiro = ${money(r.profit)}. ${r.actualGain === null ? 'Ganho sobre o custo indefinido com custo zero.' : `Ganho sobre o custo = ${money(r.profit)} ÷ ${money(r.totalCost)} × 100 = ${gainDetailed}.`} Margem sobre a venda = ${decimal(r.actualMargin, 4)}%.`);
    announceTimer = setTimeout(() => setText('live-result', `Preço ${money(r.price)}. Sobra ${money(r.profit)}. ${selectedDetail} ${r.targetActual === null ? 'Meta não comparável com custo zero.' : met ? 'Meta atendida.' : 'Meta não atendida.'}`), 600);
    return r;
  }
  function setTab(next, focus) {
    tab = next;
    render();
    if (focus) $('tab-' + next).focus();
  }
  function resetDefaults() {
    tab = 'forward';
    $('basis').value = 'cost';
    $('pricing-method').value = 'markup';
    for (const [key, value] of Object.entries(defaultValues)) $(key).value = value;
    render();
  }
  $('form-panel').addEventListener('submit', e => e.preventDefault());
  $('form-panel').addEventListener('input', render);
  $('basis').addEventListener('change', render);
  $('pricing-method').addEventListener('change', render);
  for (const key of ['amount', 'packaging', 'price']) $(key).addEventListener('blur', () => {
    const n = calc.parse($(key).value, true);
    if (Number.isFinite(n) && n >= 0 && n <= 1e9) { $(key).value = decimal(calc.round(n)); render(); }
  });
  for (const name of ['forward', 'inverse']) {
    $('tab-' + name).addEventListener('click', () => setTab(name));
    $('tab-' + name).addEventListener('keydown', e => {
      if (['ArrowLeft', 'ArrowRight', 'Home', 'End'].includes(e.key)) {
        e.preventDefault();
        setTab(e.key === 'Home' ? 'forward' : e.key === 'End' ? 'inverse' : tab === 'forward' ? 'inverse' : 'forward', true);
      }
    });
  }
  $('reset').addEventListener('click', resetDefaults);
  render();

  const context = document.modelContext;
  if (context && typeof context.registerTool === 'function') {
    const lifetime = new AbortController();
    const schema = { type: 'object', properties: {
      mode: { type: 'string', enum: ['cost', 'base', 'inverse'] },
      pricingMethod: { type: 'string', enum: ['markup', 'margin'], description: 'markup calcula ganho sobre o custo; margin calcula margem sobre o preço de venda. Padrão: markup.' },
      amount: { type: 'number', description: 'Custo líquido ou base sem tributos, em reais.' },
      packaging: { type: 'number', description: 'Custo de embalagem por unidade em reais, padrão 0 para chamadas ao simulador.' },
      price: { type: 'number', description: 'Preço final em reais, obrigatório no modo inverse.' },
      icms: { type: 'number', description: 'Alíquota percentual de ICMS.' },
      cbs: { type: 'number', description: 'Alíquota percentual de CBS.' },
      ibs: { type: 'number', description: 'Alíquota percentual de IBS.' },
      financial: { type: 'number', description: 'Custo financeiro estimado do split payment, percentual total sobre o custo líquido da operação, de 0 a 100; padrão 1%.' },
      margin: { type: 'number', description: 'Percentual desejado na base escolhida por pricingMethod. Em markup aceita 100% ou mais; em margin deve ser menor que 100%.' }
    }, required: ['mode', 'amount', 'icms', 'cbs', 'ibs', 'margin'], additionalProperties: false };
    try {
      Promise.resolve(context.registerTool({ name: 'configure_apolo_pricing', title: 'Simular preço ou ganho Apolo',
        description: 'Configura os valores visíveis do precificador e calcula preço, bases, tributos e ganho sobre o custo no cenário de planejamento. Não salva nem transmite dados.',
        inputSchema: schema, annotations: { readOnlyHint: false, untrustedContentHint: false },
        execute(input) {
          if (!input || typeof input !== 'object' || Object.keys(input).some(k => !Object.prototype.hasOwnProperty.call(schema.properties, k))) throw new Error('Dados de simulação inválidos.');
          const result = calc.calculate(input);
          if (!result.ok) throw new Error(Object.values(result.errors).join(' '));
          tab = input.mode === 'inverse' ? 'inverse' : 'forward';
          $('basis').value = input.mode === 'base' ? 'base' : 'cost';
          $('pricing-method').value = input.pricingMethod ?? 'markup';
          for (const key of ['amount', 'icms', 'cbs', 'ibs', 'margin']) $(key).value = String(input[key]).replace('.', ',');
          $('packaging').value = decimal(input.packaging ?? 0);
          $('financial').value = String(input.financial ?? 1).replace('.', ',');
          if (input.mode === 'inverse') $('price').value = String(input.price).replace('.', ',');
          return render();
        }
      }, { signal: lifetime.signal })).catch(() => {});
      window.addEventListener('pagehide', () => lifetime.abort(), { once: true });
    } catch (_) {  }
  }
})();
