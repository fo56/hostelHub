export interface IssueCategory {
  name: string;
  isActive: boolean;
}

/** Offered in Settings and to students until an admin saves a list of their own. */
const DEFAULT_ISSUE_CATEGORIES = ['Electrician', 'Plumbing', 'Carpenter', 'Cleaning', 'Other'];

/** The hostel's own issue categories, or the defaults if it has none. */
export const issueCategoriesOf = (hostel?: { issueCategories?: Iterable<IssueCategory> | null } | null): IssueCategory[] => {
  const own = [...(hostel?.issueCategories ?? [])];
  return own.length > 0 ? own : DEFAULT_ISSUE_CATEGORIES.map((name) => ({ name, isActive: true }));
};
