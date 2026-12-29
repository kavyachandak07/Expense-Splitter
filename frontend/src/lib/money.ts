export function formatPaise(paise: number): string {
    const rupees = Math.abs(paise) / 100;
    const formatted = new Intl.NumberFormat('en-IN', {
        minimumFractionDigits: paise % 100 === 0 ? 0 : 2,
        maximumFractionDigits: 2,
    }).format(rupees);
    return `${paise < 0 ? '-' : ''}₹${formatted}`;
}
export function rupeesToPaise(input: string): number {
    const normalized = input.trim();
    if (!/^\d+(\.\d{1,2})?$/.test(normalized)) {
        throw new Error('Enter a valid amount in rupees (up to 2 decimal places).');
    }
    const [rupees, paise = ''] = normalized.split('.');
    return Number(rupees) * 100 + Number(paise.padEnd(2, '0'));
}