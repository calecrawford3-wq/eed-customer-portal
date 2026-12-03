export function expenseAccountKind(category: string) {
  switch (category) {
    case 'parts_cogs': return 'reserve';
    case 'labor': return 'payroll';
    case 'taxes': return 'tax';
    case 'utilities': case 'rent': case 'insurance': return 'operating';
    default: return 'savings';
  }
}
