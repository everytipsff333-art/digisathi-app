export const productCategories = [
  "Personal Loan",
  "Bank Accounts",
  "Insurance",
  "Credit Cards",
  "Demat Accounts",
  "Investment",
  "Mutual Fund",
] as const;

export type ProductCategory = (typeof productCategories)[number];

const categoryAliases: Record<ProductCategory, readonly string[]> = {
  "Personal Loan": ["personalloan", "personalloans"],
  "Bank Accounts": ["bankaccount", "bankaccounts"],
  Insurance: ["insurance"],
  "Credit Cards": ["creditcard", "creditcards"],
  "Demat Accounts": ["demataccount", "demataccounts"],
  Investment: ["investment", "investments"],
  "Mutual Fund": ["mutualfund", "mutualfunds"],
};

function categoryKey(value: string) {
  return value.toLowerCase().replace(/[^a-z0-9]/g, "");
}

export function getProductCategory(value: string): ProductCategory | undefined {
  const key = categoryKey(value);
  return productCategories.find((category) =>
    categoryAliases[category].includes(key),
  );
}

export function getProductCategoryAliases(category: ProductCategory) {
  return categoryAliases[category];
}
