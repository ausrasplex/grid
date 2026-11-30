// The kinds of gear a worker keeps (docs/worker-assets-block.md). A fixed
// list, like the Wallet's ticket types: a worker's own gear doesn't need
// categories with their own fields the way a business's register does.
// `icon` is a lucide icon name the screens draw (ui/category-icon.tsx).

export interface WorkerAssetCategory {
  id: string;
  name: string;
  icon: string;
}

export const WORKER_ASSET_CATEGORIES: WorkerAssetCategory[] = [
  { id: "power-tools", name: "Power tools", icon: "drill" },
  { id: "batteries", name: "Batteries and chargers", icon: "battery-charging" },
  { id: "hand-tools", name: "Hand tools", icon: "hammer" },
  { id: "test-equipment", name: "Test equipment", icon: "gauge" },
  { id: "leads", name: "Leads and cords", icon: "plug" },
  { id: "ladders", name: "Ladders and access", icon: "construction" },
  { id: "safety", name: "Safety gear and PPE", icon: "hard-hat" },
  { id: "lighting", name: "Lighting", icon: "lamp" },
  { id: "measuring", name: "Measuring and layout", icon: "ruler" },
  { id: "storage", name: "Bags, boxes and storage", icon: "briefcase" },
  { id: "phone-tablet", name: "Phone, tablet and laptop", icon: "smartphone" },
  { id: "other", name: "Other", icon: "package" },
];

export const categoryIds = WORKER_ASSET_CATEGORIES.map((category) => category.id) as [string, ...string[]];

export function categoryOf(id: string): WorkerAssetCategory {
  return WORKER_ASSET_CATEGORIES.find((category) => category.id === id) ?? WORKER_ASSET_CATEGORIES[WORKER_ASSET_CATEGORIES.length - 1]!;
}

/**
 * Tool brands offered as you type a make before you've used them yourself
 * (Docket's brand chips; your own makes are offered first). Typing anything
 * else is fine: it's offered next time.
 */
export const COMMON_MAKES = [
  "Makita",
  "Milwaukee",
  "DeWalt",
  "Bosch",
  "Hilti",
  "Metabo",
  "HiKOKI",
  "Ryobi",
  "Festool",
  "AEG",
  "Fluke",
  "Kewtech",
  "Megger",
  "HPM",
  "Klein Tools",
  "Knipex",
  "Wera",
  "Wiha",
  "Kincrome",
  "Sidchrome",
  "Stanley",
  "Irwin",
  "Bahco",
  "Ledlenser",
  "Gorilla",
  "Bailey",
];
