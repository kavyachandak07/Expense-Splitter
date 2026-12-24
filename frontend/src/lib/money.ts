export function formatPaise(paise: number): string {
    const rupees = Math.abs(paise) / 100;
    const formatted = new Intl.NumberFormat('en-IN', {
        minimumFractionDigits: paise % 100 === 0 ? 0 : 2,
        maximumFractionDigits: 2,
    }).format(rupees);
    return `${paise < 0 ? '-' : ''}₹${formatted}`;
}