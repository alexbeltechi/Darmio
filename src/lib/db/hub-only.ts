/**
 * What the hub keeps when the project living in it is deleted: the install's
 * own records (accounts, the project list, Home's layout, the brain). Pure,
 * so the rule can be tested without a database.
 */
export const HUB_ONLY = new Set<string>(["users", "projects", "planner", "brain", "login_attempts", "password_resets"]);

/** Whether deleting a project drops this collection of its database (`inHub`: the project shares the hub's). */
export function dropsWithProject(name: string, inHub: boolean): boolean {
  if (name.startsWith("system.")) return false;
  return !(inHub && HUB_ONLY.has(name));
}
