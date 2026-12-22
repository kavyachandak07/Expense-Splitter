// Muted royal jewel-tone palette tailored for warm dark surfaces
const MEMBER_PALETTE = [
  { hex: "#D4AF6A", bg: "bg-[#D4AF6A]/15", text: "text-[#E5C78B]", border: "border-[#D4AF6A]/35", dot: "bg-[#D4AF6A]" }, // Gold
  { hex: "#76B59C", bg: "bg-[#76B59C]/15", text: "text-[#96CFB8]", border: "border-[#76B59C]/35", dot: "bg-[#76B59C]" }, // Jade
  { hex: "#C87D87", bg: "bg-[#C87D87]/15", text: "text-[#E09EA7]", border: "border-[#C87D87]/35", dot: "bg-[#C87D87]" }, // Burgundy Rose
  { hex: "#8FA8D6", bg: "bg-[#8FA8D6]/15", text: "text-[#B1C5EB]", border: "border-[#8FA8D6]/35", dot: "bg-[#8FA8D6]" }, // Royal Slate Blue
  { hex: "#B892D4", bg: "bg-[#B892D4]/15", text: "text-[#D1B2E8]", border: "border-[#B892D4]/35", dot: "bg-[#B892D4]" }, // Amethyst
  { hex: "#D99B66", bg: "bg-[#D99B66]/15", text: "text-[#EBB688]", border: "border-[#D99B66]/35", dot: "bg-[#D99B66]" }, // Copper
  { hex: "#78B7C2", bg: "bg-[#78B7C2]/15", text: "text-[#9BD0DA]", border: "border-[#78B7C2]/35", dot: "bg-[#78B7C2]" }, // Peacock
  { hex: "#B5BE7A", bg: "bg-[#B5BE7A]/15", text: "text-[#CFD69A]", border: "border-[#B5BE7A]/35", dot: "bg-[#B5BE7A]" }, // Olive
];

export function getMemberColor(userId) {
  if (!userId) return MEMBER_PALETTE[0];
  let hash = 0;
  for (let i = 0; i < userId.length; i++) {
    hash = (hash * 31 + userId.charCodeAt(i)) >>> 0;
  }
  return MEMBER_PALETTE[hash % MEMBER_PALETTE.length];
}

export function getSmartInitials(name) {
  if (!name) return "??";
  const parts = name.trim().split(/\s+/);
  if (parts.length >= 2) {
    return (parts[0][0] + parts[1][0]).toUpperCase();
  }
  const single = parts[0];
  const digitMatch = single.match(/^([a-zA-Z]).*?(\d+)$/);
  if (digitMatch) {
    return (digitMatch[1] + digitMatch[2]).toUpperCase().slice(0, 3);
  }
  return single.slice(0, 2).toUpperCase();
}