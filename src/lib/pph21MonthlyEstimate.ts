// Monthly effective rates in the annex to PP 58/2023. Rates are basis points.
// Upper limits are inclusive. A null upper limit is unbounded.
export const PPH21_MONTHLY_RATES: Record<"A" | "B" | "C", readonly (readonly [number | null, number])[]> = {
  A: [
    [5400000, 0], [5650000, 25], [5950000, 50], [6300000, 75], [6750000, 100], [7500000, 125],
    [8550000, 150], [9650000, 175], [10050000, 200], [10350000, 225], [10700000, 250], [11050000, 300],
    [11600000, 350], [12500000, 400], [13750000, 500], [15100000, 600], [16950000, 700], [19750000, 800],
    [24150000, 900], [26450000, 1000], [28000000, 1100], [30050000, 1200], [32400000, 1300], [35400000, 1400],
    [39100000, 1500], [43850000, 1600], [47800000, 1700], [51400000, 1800], [56300000, 1900], [62200000, 2000],
    [68600000, 2100], [77500000, 2200], [89000000, 2300], [103000000, 2400], [125000000, 2500], [157000000, 2600],
    [206000000, 2700], [337000000, 2800], [454000000, 2900], [550000000, 3000], [695000000, 3100], [910000000, 3200],
    [1400000000, 3300], [null, 3400],
  ],
  B: [
    [6200000, 0], [6500000, 25], [6850000, 50], [7300000, 75], [9200000, 100], [10750000, 150],
    [11250000, 200], [11600000, 250], [12600000, 300], [13600000, 400], [14950000, 500], [16400000, 600],
    [18450000, 700], [21850000, 800], [26000000, 900], [27700000, 1000], [29350000, 1100], [31450000, 1200],
    [33950000, 1300], [37100000, 1400], [41100000, 1500], [45800000, 1600], [49500000, 1700], [53800000, 1800],
    [58500000, 1900], [64000000, 2000], [71000000, 2100], [80000000, 2200], [93000000, 2300], [109000000, 2400],
    [129000000, 2500], [163000000, 2600], [211000000, 2700], [374000000, 2800], [459000000, 2900], [555000000, 3000],
    [704000000, 3100], [957000000, 3200], [1405000000, 3300], [null, 3400],
  ],
  C: [
    [6600000, 0], [6950000, 25], [7350000, 50], [7800000, 75], [8850000, 100], [9800000, 125],
    [10950000, 150], [11200000, 175], [12050000, 200], [12950000, 300], [14150000, 400], [15550000, 500],
    [17050000, 600], [19500000, 700], [22700000, 800], [26600000, 900], [28100000, 1000], [30100000, 1100],
    [32600000, 1200], [35400000, 1300], [38900000, 1400], [43000000, 1500], [47400000, 1600], [51200000, 1700],
    [55800000, 1800], [60400000, 1900], [66700000, 2000], [74500000, 2100], [83200000, 2200], [95600000, 2300],
    [110000000, 2400], [134000000, 2500], [169000000, 2600], [221000000, 2700], [390000000, 2800], [463000000, 2900],
    [561000000, 3000], [709000000, 3100], [965000000, 3200], [1419000000, 3300], [null, 3400],
  ],
};

export const PTKP_CATEGORIES = {
  "TK/0": "A", "TK/1": "A", "K/0": "A",
  "TK/2": "B", "TK/3": "B", "K/1": "B", "K/2": "B", "K/3": "C",
} as const;

export type PtkpStatus = keyof typeof PTKP_CATEGORIES;

const ANNUAL_PTKP: Record<PtkpStatus, number> = {
  "TK/0": 54000000, "TK/1": 58500000, "TK/2": 63000000, "TK/3": 67500000,
  "K/0": 58500000, "K/1": 63000000, "K/2": 67500000, "K/3": 72000000,
};

// Full calendar year, resident permanent employee, one employer, no special facilities.
// Net income must already include the applicable allowable deductions.
export function estimateAnnualPph21(net: number, ptkp: PtkpStatus, withheld: number, fullYearConfirmed: boolean) {
  if (!fullYearConfirmed) throw new Error("Penghitungan ini hanya untuk pegawai tetap satu pemberi kerja selama setahun penuh.");
  if (!Number.isSafeInteger(net) || net < 0 || !Number.isSafeInteger(withheld) || withheld < 0 || !Object.hasOwn(ANNUAL_PTKP, ptkp))
    throw new Error("Penghasilan neto, PTKP, atau potongan sebelumnya tidak valid.");
  const allowance = ANNUAL_PTKP[ptkp];
  const taxable = Math.floor(Math.max(0, net - allowance) / 1000) * 1000;
  const layers: [number | null, number][] = [[60000000, 5], [250000000, 15], [500000000, 25], [5000000000, 30], [null, 35]];
  let lower = 0, tax = 0n;
  for (const [upper, rate] of layers) {
    const amount = Math.max(0, Math.min(taxable, upper ?? taxable) - lower);
    tax += BigInt(amount) * BigInt(rate) / 100n;
    if (upper === null || taxable <= upper) break;
    lower = upper;
  }
  const annualTax = Number(tax);
  return { allowance, taxable, annualTax, difference: annualTax - withheld };
}

// An estimate for a permanent employee in a non-final tax period only.
export function estimateMonthlyPph21(gross: number, ptkp: PtkpStatus, period: "regular" | "last") {
  if (period !== "regular") throw new Error("Masa pajak terakhir memerlukan penghitungan tahunan.");
  if (!Number.isSafeInteger(gross) || gross < 0 || !Object.hasOwn(PTKP_CATEGORIES, ptkp))
    throw new Error("Penghasilan bruto atau status PTKP tidak valid.");
  const category = PTKP_CATEGORIES[ptkp];
  const bracket = PPH21_MONTHLY_RATES[category].find(([upper]) => upper === null || gross <= upper);
  if (!bracket) throw new Error("Tarif belum tersedia.");
  const [upper, basisPoints] = bracket;
  const tax = Number(BigInt(gross) * BigInt(basisPoints) / 10000n);
  return { category, basisPoints, upper, tax };
}
