const $ = (selector, root = document) => root.querySelector(selector);
const $$ = (selector, root = document) => [...root.querySelectorAll(selector)];
const form = $("#calculatorForm");
const STORAGE_KEY = "zero-carbon-factory-calculator-v2";
let currentStep = 1;
let lastReport = null;

const ENERGY_FACTORS = {
  electricityEquivalent: 0.1229,
  electricityEquivalentValue: 0.2856,
  naturalGasTce: 1.2143,
  rawCoalTce: 0.7143,
  gasolineTce: 1.4714,
  dieselTce: 1.4571,
  lpgTce: 1.7143,
  purchasedHeatTce: 0.03412,
  naturalGasCo2: 2.1622,
  rawCoalCo2: 1.9003,
  gasolineCo2: 2.9251,
  dieselCo2: 3.0959,
  lpgCo2: 3.1013
};

const platformFunctionNames = [
  "能耗查询", "能源消费量和强度计算", "能源消费分析与策略推荐", "能效对标", "能流分析", "能效平衡与优化",
  "用能与碳排放预算管理", "碳排放核算", "产品碳足迹核算", "供应链碳管理", "碳核查支撑", "碳资产管理", "智能分析与辅助决策"
];

$("#platformFunctions").innerHTML = platformFunctionNames
  .map((name, index) => `<label><input type="checkbox" name="platformFunctions" value="${index + 1}" />${index + 1}. ${name}</label>`)
  .join("");

function num(name) {
  const el = form.elements[name];
  if (!el) return 0;
  const value = Number(el.value);
  return Number.isFinite(value) ? value : 0;
}

function radio(name) {
  return form.querySelector(`input[name="${name}"]:checked`)?.value || "";
}

function yes(name) { return radio(name) === "yes"; }
function checkedCount(name) { return $$(`input[name="${name}"]:checked`, form).length; }
function format(value, digits = 2) { return Number(value).toLocaleString("zh-CN", { maximumFractionDigits: digits, minimumFractionDigits: digits }); }
function formatCompact(value, digits = 2) { return Number(value).toLocaleString("zh-CN", { maximumFractionDigits: digits }); }

function calculateEnergyInputs() {
  const electricityKwh = num("electricityUse") * 10000;
  const naturalGasM3 = num("naturalGasUse") * 10000;
  const commonEnergyTce =
    naturalGasM3 * ENERGY_FACTORS.naturalGasTce / 1000
    + num("rawCoalUse") * ENERGY_FACTORS.rawCoalTce
    + num("gasolineUse") * ENERGY_FACTORS.gasolineTce
    + num("dieselUse") * ENERGY_FACTORS.dieselTce
    + num("lpgUse") * ENERGY_FACTORS.lpgTce
    + num("purchasedHeatUse") * ENERGY_FACTORS.purchasedHeatTce
    + num("otherFossilTce")
    + num("otherNonFossilTce");
  const eligibilityEnergy = commonEnergyTce + electricityKwh * ENERGY_FACTORS.electricityEquivalent / 1000;
  const e1 = commonEnergyTce + electricityKwh * ENERGY_FACTORS.electricityEquivalentValue / 1000;
  const rawMaterialEnergy = num("rawMaterialEnergyTce");
  const e2 = Math.max(0, e1 - rawMaterialEnergy);
  const greenPower = num("physicalGreenPower") + num("tradedGreenPower") + num("greenCertificatePower");
  const nonFossil = greenPower * 10000 * ENERGY_FACTORS.electricityEquivalentValue / 1000 + num("otherNonFossilTce");

  const combustionCarbon =
    naturalGasM3 * ENERGY_FACTORS.naturalGasCo2 / 1000
    + num("rawCoalUse") * ENERGY_FACTORS.rawCoalCo2
    + num("gasolineUse") * ENERGY_FACTORS.gasolineCo2
    + num("dieselUse") * ENERGY_FACTORS.dieselCo2
    + num("lpgUse") * ENERGY_FACTORS.lpgCo2
    + num("otherFuelCarbon");
  const chargeableElectricityKwh = Math.max(0, (num("electricityUse") - greenPower) * 10000);
  const electricityCarbon = chargeableElectricityKwh * num("electricityEmissionFactor") / 1000;
  const carbonTotal = Math.max(0,
    combustionCarbon + electricityCarbon + num("autoProcess") + num("autoPurchasedHeat") + num("autoWaste")
    - num("autoCarbonDeduction")
  );

  return {
    eligibilityEnergy, e1, e2, rawMaterialEnergy, nonFossil,
    electricity: num("electricityUse"), greenPower,
    combustionCarbon, electricityCarbon, carbonTotal
  };
}

function updateEnergyCalculations() {
  const energy = calculateEnergyInputs();
  const values = {
    eligibilityEnergy: energy.eligibilityEnergy,
    energyE1: energy.e1,
    energyE2: energy.e2,
    nonFossilEnergy: energy.nonFossil,
    totalElectricity: energy.electricity
  };
  Object.entries(values).forEach(([name, value]) => {
    if (form.elements[name]) form.elements[name].value = Number(value.toFixed(6));
  });
  const textValues = {
    calcEligibilityEnergy: energy.eligibilityEnergy,
    calcEnergyE1: energy.e1,
    calcEnergyE2: energy.e2,
    calcCombustionCarbon: energy.combustionCarbon,
    calcTotalElectricity: energy.electricity,
    calcNonFossilEnergy: energy.nonFossil,
    calcGreenPowerTotal: energy.greenPower
  };
  Object.entries(textValues).forEach(([id, value]) => { if ($(`#${id}`)) $(`#${id}`).textContent = format(value); });
  if ($("#autoCombustionCarbon")) $("#autoCombustionCarbon").textContent = `${format(energy.combustionCarbon)} tCO₂`;
  if ($("#autoElectricityCarbon")) $("#autoElectricityCarbon").textContent = `${format(energy.electricityCarbon)} tCO₂`;
  if ($("#autoCarbonTotal")) $("#autoCarbonTotal").textContent = `${format(energy.carbonTotal)} tCO₂`;
}

function showToast(message) {
  const toast = $("#toast");
  toast.textContent = message;
  toast.classList.add("show");
  clearTimeout(showToast.timer);
  showToast.timer = setTimeout(() => toast.classList.remove("show"), 2200);
}

function setStep(step) {
  currentStep = step;
  $$('[data-step-panel]').forEach(panel => panel.classList.toggle("is-active", Number(panel.dataset.stepPanel) === step));
  $$('[data-step-link]').forEach(link => {
    const linkStep = Number(link.dataset.stepLink);
    link.classList.toggle("is-active", linkStep === step);
    link.classList.toggle("is-complete", linkStep < step);
  });
  window.scrollTo({ top: $(".workspace").offsetTop - 16, behavior: "smooth" });
}

function syncEntityType() {
  const isManufacturing = $("#entityType").value === "manufacturing";
  $("#manufacturingQualifications").hidden = !isManufacturing;
  $("#computingQualifications").hidden = isManufacturing;
  $$(".manufacturing-only").forEach(el => el.hidden = !isManufacturing);
}

function syncCarbonMode() {
  const mode = radio("carbonMode") || "energy";
  $("#carbonEnergyMode").hidden = mode !== "energy";
  $("#carbonTotalMode").hidden = mode !== "total";
  $("#carbonPartsMode").hidden = mode !== "parts";
  updateEnergyCalculations();
  updatePartsTotal();
}

function getCarbonTotal() {
  if (radio("carbonMode") === "energy") return calculateEnergyInputs().carbonTotal;
  if (radio("carbonMode") === "total") return num("carbonTotal");
  return Math.max(0,
    num("cCombustion") + num("cProcess") + num("cPurchasedPower") + num("cPurchasedHeat") + num("cWaste")
    - num("cExportPower") - num("cExportHeat") - num("cRecovered")
  );
}

function updatePartsTotal() { $("#carbonPartsTotal").textContent = format(getCarbonTotal()); }

function validateStepOne() {
  let valid = true;
  const entity = $("#entityType").value;
  const names = entity === "manufacturing"
    ? ["mLegal", "mScale", "mGreenFactory", "mEfficiency", "carbonSystem", "management", "compliance"]
    : ["cLegal", "cBoundary", "cAiCenter", "cPue", "cGreenList", "carbonSystem", "management", "compliance"];
  $$('[data-required-radio]').forEach(group => group.classList.remove("is-invalid"));
  names.forEach(name => {
    if (!radio(name)) {
      form.querySelector(`input[name="${name}"]`).closest(".choice-group").classList.add("is-invalid");
      valid = false;
    }
  });
  if (entity === "computing" && radio("cAiCenter") === "no" && !$("#standardRacks").value) {
    $("#standardRacks").setCustomValidity("非智算中心请填写标准机架数量");
    $("#standardRacks").reportValidity();
    valid = false;
  } else {
    $("#standardRacks").setCustomValidity("");
  }
  if (!valid) showToast("请补充所有必填资格信息");
  return valid;
}

function validateStepTwo() {
  updateEnergyCalculations();
  const required = ["electricityUse", "physicalGreenPower"];
  if (radio("carbonMode") === "total") required.push("carbonTotal");
  for (const name of required) {
    const el = form.elements[name];
    if (el.value === "" || Number(el.value) < 0) {
      el.setCustomValidity("请填写有效的非负数值");
      el.reportValidity();
      el.addEventListener("input", () => el.setCustomValidity(""), { once: true });
      return false;
    }
  }
  const energy = calculateEnergyInputs();
  if (energy.e1 <= 0 || energy.e2 <= 0 || energy.electricity <= 0) {
    showToast("请填写年度用电量，并确保自动折算的 E₁、E₂ 大于 0");
    return false;
  }
  if (energy.rawMaterialEnergy > energy.e1) {
    showToast("作为原料使用的能源不能大于综合能源消费量 E₁");
    return false;
  }
  if (energy.nonFossil > energy.e2) {
    showToast("非化石能源消费量 R 不能大于 E₂");
    return false;
  }
  if (energy.greenPower > energy.electricity) {
    showToast("物理绿电、电能量交易和绿证核销量合计不能大于总用电量");
    return false;
  }
  return true;
}

function buildQualifications(entity) {
  if (entity === "manufacturing") {
    return [
      { label: "独立法人或独立核算单位", pass: yes("mLegal") },
      { label: "实际生产的规模以上工业企业", pass: yes("mScale") },
      { label: "年综合能源消费量不低于 1000 tce（当量值）", pass: num("eligibilityEnergy") >= 1000, detail: `自动折算 ${formatCompact(num("eligibilityEnergy"))} tce` },
      { label: "已入选国家绿色工厂名单", pass: yes("mGreenFactory") },
      { label: "主要产品能效达到先进值/标杆或行业领先", pass: yes("mEfficiency") },
      { label: "已建立可测量、可报告、可核查的碳核算体系", pass: yes("carbonSystem") },
      { label: "节能降碳战略及相关管理体系完善", pass: yes("management") },
      { label: "近三年无通知列明的否决情形", pass: yes("compliance") }
    ];
  }
  const aiCenter = yes("cAiCenter");
  return [
    { label: "设施所有者具有独立法人资格", pass: yes("cLegal") },
    { label: "产权、物理边界及供配电/制冷系统符合要求", pass: yes("cBoundary") },
    { label: aiCenter ? "智算中心，机架规模要求不适用" : "标准机架规模不小于 3000 个", pass: aiCenter || num("standardRacks") >= 3000, detail: aiCenter ? "不适用" : `已填 ${formatCompact(num("standardRacks"), 0)} 个` },
    { label: "PUE 达到 GB 40879—2021 中 2 级及以上", pass: yes("cPue") },
    { label: "已入选国家绿色算力设施名单", pass: yes("cGreenList") },
    { label: "已建立可测量、可报告、可核查的碳核算体系", pass: yes("carbonSystem") },
    { label: "节能降碳战略及相关管理体系完善", pass: yes("management") },
    { label: "近三年无通知列明的否决情形", pass: yes("compliance") }
  ];
}

function calculate() {
  updateEnergyCalculations();
  const energy = calculateEnergyInputs();
  const entity = $("#entityType").value;
  const carbon = getCarbonTotal();
  const e1 = energy.e1;
  const e2 = energy.e2;
  const nonFossil = energy.nonFossil;
  const electricity = energy.electricity;
  const physical = num("physicalGreenPower");
  const intensity = carbon / e1;
  const nonFossilShare = nonFossil / e2 * 100;
  const physicalShare = physical / electricity * 100;
  const physicalApplicable = electricity >= 500;
  const physicalBasicRequired = physicalApplicable && entity === "manufacturing";
  const qualifications = buildQualifications(entity);
  const metrics = [
    {
      key: "intensity", name: "单位能耗碳排放", symbol: "I", value: intensity, unit: "tCO₂/tce",
      basic: "≤ 1.8", target: "≤ 0.2", pass: intensity <= 1.8,
      gap: intensity <= 1.8 ? "已达到申报基本要求" : `需至少减少 ${format((intensity - 1.8) * e1)} tCO₂`,
      progress: Math.min(100, 1.8 / Math.max(intensity, .0001) * 100)
    },
    {
      key: "nonFossil", name: "非化石能源消费占比", symbol: "r", value: nonFossilShare, unit: "%",
      basic: "≥ 30%", target: "≥ 95%", pass: nonFossilShare >= 30,
      gap: nonFossilShare >= 30 ? "已达到申报基本要求" : `至少还需增加 ${format(Math.max(0, e2 * .3 - nonFossil))} tce 非化石能源`,
      progress: Math.min(100, nonFossilShare / 30 * 100)
    },
    {
      key: "physical", name: "物理认定非化石电力占比", symbol: "Eui", value: physicalShare, unit: "%",
      basic: entity === "computing" ? "算力设施不设基本要求" : physicalApplicable ? "≥ 10%" : "用电量≤500万，不适用",
      target: physicalApplicable ? "≥ 35%" : "当前不适用",
      pass: !physicalBasicRequired || physicalShare >= 10, na: !physicalBasicRequired,
      gap: !physicalBasicRequired ? (entity === "computing" ? "申报阶段不设基本门槛" : "年用电量未超过适用范围") : physicalShare >= 10 ? "已达到申报基本要求" : `至少还需增加 ${format(Math.max(0, electricity * .1 - physical))} 万 kWh 物理绿电`,
      progress: physicalBasicRequired ? Math.min(100, physicalShare / 10 * 100) : Math.min(100, physicalShare / 35 * 100)
    }
  ];
  const qualPass = qualifications.every(item => item.pass);
  const metricPass = metrics.every(item => item.pass);
  const allPass = qualPass && metricPass;
  const totalChecks = qualifications.length + metrics.filter(m => !m.na).length;
  const passedChecks = qualifications.filter(q => q.pass).length + metrics.filter(m => !m.na && m.pass).length;
  return { entity, carbon, e1, e2, nonFossil, electricity, physical, energy, intensity, nonFossilShare, physicalShare, physicalApplicable, qualifications, metrics, qualPass, metricPass, allPass, totalChecks, passedChecks };
}

function renderReport(report) {
  lastReport = report;
  $("#emptyResult").hidden = true;
  $("#resultContent").hidden = false;
  const company = $("#companyName").value.trim() || "当前申报单位";
  $("#resultHero").classList.toggle("is-fail", !report.allPass);
  $("#resultStatusIcon").textContent = report.allPass ? "✓" : "!";
  $("#resultTitle").textContent = report.allPass ? "满足基本申报门槛" : "暂不满足申报门槛";
  $("#resultSummary").textContent = report.allPass
    ? `${company}所填资格与核心指标均达到基本要求，可进一步准备建设方案与佐证材料。`
    : `${company}存在未通过项，请优先补齐硬性资格或核心指标差距后再推进申报。`;
  $("#passScore").textContent = `${report.passedChecks}/${report.totalChecks}`;
  $("#applicabilityNote").textContent = report.physicalApplicable ? "年度用电量 ≥ 500 万 kWh，指标 1.3 适用" : "年度用电量 < 500 万 kWh，指标 1.3 不适用";

  $("#metricResults").innerHTML = report.metrics.map(metric => `
    <article class="metric-card ${metric.pass ? "" : "is-fail"} ${metric.na ? "is-na" : ""}">
      <div class="metric-top"><span>${metric.symbol} · ${metric.name}</span><span class="status-pill">${metric.na ? "不作基本判定" : metric.pass ? "达标" : "未达标"}</span></div>
      <div class="metric-value">${format(metric.value)} <small>${metric.unit}</small></div>
      <div class="metric-target">申报基本要求：${metric.basic}</div>
      <div class="progress-track"><i style="width:${metric.progress}%"></i></div>
      <p class="metric-gap">${metric.gap}</p>
      <div class="future-target">2030 建设目标：${metric.target}</div>
    </article>`).join("");

  $("#energyBreakdownResults").innerHTML = [
    ["资格门槛综合能耗", `${format(report.energy.eligibilityEnergy)} tce`],
    ["核心指标综合能耗 E₁", `${format(report.e1)} tce`],
    ["扣除原料用能后 E₂", `${format(report.e2)} tce`],
    ["非化石能源消费量 R", `${format(report.nonFossil)} tce`],
    ["燃料燃烧排放", `${format(report.energy.combustionCarbon)} tCO₂`],
    ["购入电力排放", `${format(report.energy.electricityCarbon)} tCO₂`]
  ].map(([name, value]) => `<div class="optional-metric"><span>${name}</span><strong>${value}</strong></div>`).join("");

  $("#qualificationResults").innerHTML = report.qualifications.map(item => `
    <div class="result-item ${item.pass ? "" : "is-fail"}"><b>${item.pass ? "✓" : "×"}</b><span>${item.label}${item.detail ? `<small>${item.detail}</small>` : ""}</span></div>`).join("");

  const recs = [];
  report.qualifications.filter(q => !q.pass).forEach(q => recs.push({ title: q.label, text: "该项属于申报前置条件，建议先确认主管部门口径并补齐证明材料或建设基础。" }));
  const intensity = report.metrics[0];
  const nonFossil = report.metrics[1];
  const physical = report.metrics[2];
  if (!intensity.pass) recs.push({ title: "优先降低单位能耗碳排放", text: intensity.gap + "。可从能效提升、燃料替代、绿电和过程减排等路径拆解年度任务。" });
  if (!nonFossil.pass) recs.push({ title: "提高非化石能源消费占比", text: nonFossil.gap + "。优先评估自建新能源、绿电交易、合规绿证和非化石热力。" });
  if (!physical.pass) recs.push({ title: "扩充物理可溯源非化石电力", text: physical.gap + "。可评估自发自用、绿电直连、绿色微电网或源网荷储一体化。" });
  if (recs.length === 0) {
    recs.push({ title: "向 2030 建设目标推进", text: `当前已通过基本门槛；距离目标值仍需重点关注 I≤0.2、r≥95%${report.physicalApplicable ? "、Eui≥35%" : ""}。` });
    recs.push({ title: "准备可核查的申报证据链", text: "统一统计边界，留存能源台账、碳核算报告、绿色属性凭证、管理体系证书与建设方案年度目标。" });
  }
  $("#recommendations").innerHTML = recs.slice(0, 6).map((rec, i) => `<div class="recommendation"><strong>${String(i + 1).padStart(2, "0")} · ${rec.title}</strong><p>${rec.text}</p></div>`).join("");
  renderOptionalResults(report);
}

function renderOptionalResults(report) {
  const values = [];
  const industrialValue = num("industrialValueAdded");
  const equipmentTotal = num("equipmentPowerTotal");
  const directCarbon = num("directCarbon");
  const productTotal = num("productCategories");
  const dataTotal = num("dataPointsTotal");
  if (report.entity === "manufacturing" && industrialValue > 0) values.push(["单位工业增加值能耗", `${format(report.e1 / industrialValue, 4)} tce/万元`]);
  if (equipmentTotal > 0) values.push(["节能装备应用占比", `${format(num("equipmentPowerEfficient") / equipmentTotal * 100)}%`]);
  if (directCarbon + num("carbonRemoval") > 0) values.push(["碳清除率", `${format(num("carbonRemoval") / (directCarbon + num("carbonRemoval")) * 100)}%`]);
  if (productTotal > 0) values.push(["产品碳足迹分析占比", `${format(num("footprintCategories") / productTotal * 100)}%`]);
  if (dataTotal > 0) values.push(["能源数据自动采集率", `${format(num("dataPointsAuto") / dataTotal * 100)}%`]);
  const supplyCount = checkedCount("supplyChain");
  const functionCount = checkedCount("platformFunctions");
  if (supplyCount > 0) values.push(["供应链管理措施", `${supplyCount}/6 项`]);
  if (functionCount > 0) values.push(["能碳管理中心功能", `${functionCount}/13 项`]);
  $("#optionalResultsCard").hidden = values.length === 0;
  $("#optionalResults").innerHTML = values.map(([name, value]) => `<div class="optional-metric"><span>${name}</span><strong>${value}</strong></div>`).join("");
}

function summaryText(report) {
  const company = $("#companyName").value.trim() || "当前申报单位";
  const lines = [
    `国家级零碳工厂申报门槛速测｜${company}`,
    `统计年度：${$("#reportYear").value}年`,
    `综合结论：${report.allPass ? "满足基本申报门槛" : "暂不满足申报门槛"}`,
    `通过项：${report.passedChecks}/${report.totalChecks}`,
    `自动折算综合能耗：资格口径 ${format(report.energy.eligibilityEnergy)} tce；E₁ ${format(report.e1)} tce；E₂ ${format(report.e2)} tce`,
    `单位能耗碳排放：${format(report.intensity)} tCO₂/tce（基本要求≤1.8）`,
    `非化石能源消费占比：${format(report.nonFossilShare)}%（基本要求≥30%）`,
    `物理认定非化石电力占比：${format(report.physicalShare)}%（${report.metrics[2].basic}）`,
    "说明：本结果仅用于前期摸底，不替代正式核算、审核推荐或专家评审。"
  ];
  return lines.join("\n");
}

function saveForm() {
  const data = {};
  new FormData(form).forEach((value, key) => {
    if (data[key]) data[key] = Array.isArray(data[key]) ? [...data[key], value] : [data[key], value];
    else data[key] = value;
  });
  localStorage.setItem(STORAGE_KEY, JSON.stringify(data));
}

function restoreForm() {
  const raw = localStorage.getItem(STORAGE_KEY);
  if (!raw) return;
  try {
    const data = JSON.parse(raw);
    Object.entries(data).forEach(([name, value]) => {
      const elements = $$(`[name="${name}"]`, form);
      elements.forEach(el => {
        if (el.type === "radio") el.checked = el.value === value;
        else if (el.type === "checkbox") el.checked = Array.isArray(value) ? value.includes(el.value) : value === el.value;
        else el.value = value;
      });
    });
  } catch { localStorage.removeItem(STORAGE_KEY); }
}

function loadDemo() {
  form.reset();
  const values = {
    companyName: "华青先进材料有限公司", reportYear: 2025,
    electricityUse: 820, naturalGasUse: 50, rawCoalUse: 500, gasolineUse: 8, dieselUse: 16,
    lpgUse: 3, purchasedHeatUse: 1200, otherNonFossilTce: 100, rawMaterialEnergyTce: 0,
    physicalGreenPower: 96, tradedGreenPower: 200, greenCertificatePower: 100,
    industrialValueAdded: 36500, equipmentPowerTotal: 12600, equipmentPowerEfficient: 8700,
    directCarbon: 2840, carbonRemoval: 180, productCategories: 6, footprintCategories: 4,
    dataPointsTotal: 220, dataPointsAuto: 188
  };
  Object.entries(values).forEach(([name, value]) => { if (form.elements[name]) form.elements[name].value = value; });
  ["mLegal", "mScale", "mGreenFactory", "mEfficiency", "carbonSystem", "management", "compliance"].forEach(name => {
    form.querySelector(`input[name="${name}"][value="yes"]`).checked = true;
  });
  $$('input[name="supplyChain"]').slice(0, 4).forEach(el => el.checked = true);
  $$('input[name="platformFunctions"]').slice(0, 9).forEach(el => el.checked = true);
  syncEntityType(); syncCarbonMode(); updateEnergyCalculations(); saveForm(); setStep(1);
  showToast("已填入一组演示数据");
}

$("#entityType").addEventListener("change", syncEntityType);
$$('input[name="carbonMode"]').forEach(el => el.addEventListener("change", syncCarbonMode));
form.addEventListener("input", event => {
  event.target.closest(".choice-group")?.classList.remove("is-invalid");
  updateEnergyCalculations();
  updatePartsTotal();
  saveForm();
});
form.addEventListener("change", saveForm);

$$('[data-next]').forEach(button => button.addEventListener("click", () => {
  if (Number(button.dataset.next) === 2 && !validateStepOne()) return;
  setStep(Number(button.dataset.next));
}));
$$('[data-back]').forEach(button => button.addEventListener("click", () => setStep(Number(button.dataset.back))));
$$('[data-step-link]').forEach(link => link.addEventListener("click", () => {
  const step = Number(link.dataset.stepLink);
  if (step === 2 && !validateStepOne()) return;
  if (step === 3 && !lastReport) { showToast("请先生成诊断结果"); return; }
  setStep(step);
}));

form.addEventListener("submit", event => {
  event.preventDefault();
  if (!validateStepOne() || !validateStepTwo()) return;
  const report = calculate();
  renderReport(report);
  saveForm();
  setStep(3);
});

$("#loadDemo").addEventListener("click", loadDemo);
$("#resetAll").addEventListener("click", () => {
  if (!confirm("确定要清空当前已填写的数据吗？")) return;
  form.reset(); localStorage.removeItem(STORAGE_KEY); lastReport = null;
  $("#emptyResult").hidden = false; $("#resultContent").hidden = true;
  syncEntityType(); syncCarbonMode(); updateEnergyCalculations(); setStep(1); showToast("数据已清空");
});
$("#printReport").addEventListener("click", () => window.print());
$("#copySummary").addEventListener("click", async () => {
  if (!lastReport) return;
  try { await navigator.clipboard.writeText(summaryText(lastReport)); showToast("结果摘要已复制"); }
  catch { showToast("复制失败，请使用打印导出"); }
});

restoreForm();
syncEntityType();
syncCarbonMode();
updateEnergyCalculations();
