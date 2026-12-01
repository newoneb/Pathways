// Path-graph nodes (spec §13: a node is a (role_family, org_type, org_id, org_group_id) tuple).
// Encoded as `family|org_type|org_id|group_id`, where "*" means "any" (an aggregate level).
//   role  level: `investment banking analyst|bank|*|*`   destinations and reverse paths
//   org   level: `*|bank|12|*`                           /exits/[org]
//   group level: `*|bank|12|40`                          /exits/[org]/[group]
//   type  level: `*|bank|*|*`                            small orgs roll up here (§14.5)
import { ORG_TYPE_LABELS, type OrgType, titleCase } from "./taxonomy";

export type NodeLevel = "role" | "org" | "group" | "type";
export type NodeParts = { family: string; orgType: string; orgId: string; groupId: string };

export const roleNode = (family: string, orgType: string) => `${family}|${orgType}|*|*`;
export const orgNode = (orgType: string, orgId: number) => `*|${orgType}|${orgId}|*`;
export const groupNode = (orgType: string, orgId: number, groupId: number) => `*|${orgType}|${orgId}|${groupId}`;
export const typeNode = (orgType: string) => `*|${orgType}|*|*`;

export function parseNode(key: string): NodeParts {
  const [family = "*", orgType = "*", orgId = "*", groupId = "*"] = key.split("|");
  return { family, orgType, orgId, groupId };
}

export function nodeLevel(key: string): NodeLevel {
  const p = parseNode(key);
  if (p.family !== "*") return "role";
  if (p.groupId !== "*") return "group";
  if (p.orgId !== "*") return "org";
  return "type";
}

/** Human label for a role-level node: "Investment banking analyst · Bank". */
export function roleNodeLabel(key: string): string {
  const { family, orgType } = parseNode(key);
  const type = ORG_TYPE_LABELS[orgType as OrgType] ?? orgType;
  if (family === "*") return type;
  const role = titleCase(family);
  return role.charAt(0) + role.slice(1);
}

export function roleNodeSubLabel(key: string): string {
  const { orgType } = parseNode(key);
  return ORG_TYPE_LABELS[orgType as OrgType] ?? orgType;
}

export const PATH_SEPARATOR = " > ";
export const joinPath = (nodes: string[]) => nodes.join(PATH_SEPARATOR);
export const splitPath = (path: string) => path.split(PATH_SEPARATOR);
