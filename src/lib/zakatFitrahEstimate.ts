// The local amil determines the monetary amount per person for the period.
export function estimateZakatFitrah(people: string, ratePerPerson: string, confirmed: boolean) {
  if (!confirmed) throw new Error("Konfirmasikan nilai per jiwa yang ditetapkan amil.");
  if (!/^[0-9]{1,7}$/.test(people) || !/^[0-9]{1,14}$/.test(ratePerPerson))
    throw new Error("Jumlah jiwa dan nilai per jiwa harus berupa bilangan bulat positif.");
  const count = BigInt(people), rate = BigInt(ratePerPerson), total = count * rate;
  if (count <= 0n || rate <= 0n || total > BigInt(Number.MAX_SAFE_INTEGER))
    throw new Error("Jumlah jiwa atau total zakat tidak valid.");
  return String(total);
}
