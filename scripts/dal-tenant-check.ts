/**
 * DAL tenant-predicate checker (warn-only).
 *
 * Tenant isolation is enforced in the DAL, and a missing tenant predicate is
 * silent: no test fails and no screen breaks. This script makes the omission
 * visible. It is a heuristic over the TypeScript AST, so it warns and never
 * blocks unless `--strict` is passed.
 *
 * Rules, for every exported function in `src/lib/dal/*.ts`:
 *
 *   1. If it references a table whose tenant is only reachable through
 *      `holder_type_id` (or whose denormalised `tenant_id` can disagree with its
 *      `holder_type_id`), it must take `tenantId` and use it in a predicate
 *      position: a Drizzle `where` / join / `eq`-family call, a `sql`
 *      template, or directly as an argument to a tenant-scoped loader
 *      (`getX(id, tenantId)`, `assertX(...)`, …) or to another exported DAL
 *      function this script checks. A loader only vouches for the ids passed
 *      with it: a predicate on some other parameter still needs `tenantId`.
 *   2. If it references a table whose `tenant_id` is a denormalised copy on
 *      rows keyed by a parent id (`action_logs`, …), it must at least take
 *      `tenantId` (writing it into `.values()` is correct there).
 *   3. A function that forwards one of its parameters to a function covered by
 *      rule 1 or 2 is covered by that rule too (`deactivateX(id)` delegating
 *      to `updateX(id, …)`). Handing `tenantId` to a non-exported helper counts
 *      only when that helper passes the same checks.
 *
 * A table counts only under its imported name, so a local `holders` array is
 * not the `holders` table.
 *
 * Functions that are safe because of their callers are listed, with the
 * evidence, in `scripts/dal-tenant-check.allow`.
 *
 * Usage:
 *   pnpm dal:check                  # warn, exit 0
 *   pnpm dal:check --strict         # exit 1 when any warning is printed
 *   pnpm dal:check --self-test      # run the inline fixtures
 */

import * as fs from "node:fs";
import * as path from "node:path";
import * as ts from "typescript";

const DAL_DIR = "src/lib/dal";
const ALLOW_FILE = "scripts/dal-tenant-check.allow";
const SKIPPED_FILES = new Set(["index.ts", "types.ts", "errors.ts"]);

/** Tables whose rows are not reliably tenant-scoped on their own (rule 1). */
const INDIRECT_TENANT_TABLES = new Set([
  "fieldDefinitions",
  "actionDefinitions",
  "scanValidations",
  "fieldValues",
  "holderTypeSummaryFields",
  "holderTypeDesigns",
]);

/**
 * Tables whose `tenant_id` is a denormalised copy on rows read by a parent id
 * (holder, holder type), so a read by that id alone crosses tenants (rule 2).
 */
const DENORMALISED_TENANT_TABLES = new Set([
  "actionLogs",
  "credentials",
  "holderSnapshots",
  "holderTypeActiveZoneFields",
]);

/** Callees whose arguments are predicate positions. */
const PREDICATE_FUNCTIONS = new Set(["eq", "and", "or", "exists", "inArray"]);
const PREDICATE_METHODS = new Set(["where", "innerJoin", "leftJoin"]);

/** Loaders that scope the ids they are given to the tenant they are given. */
const SCOPED_LOADER_PREFIXES = [
  "get",
  "assert",
  "require",
  "verify",
  "ensure",
  "load",
];

const TENANT_ID = "tenantId";

const NO_TENANT_PARAM = "no tenantId parameter";
const NO_PREDICATE = "tenantId never used in a predicate";

/** 0 = out of scope, 1 = rule 2 only, 2 = rule 1. */
type Level = 0 | 1 | 2;

interface Finding {
  file: string;
  line: number;
  name: string;
  reason: string;
}

interface Unit {
  file: string;
  name: string;
  line: number;
  exported: boolean;
  node: ts.FunctionLikeDeclaration;
  body: ts.Node;
  sf: ts.SourceFile;
  /** Names imported by the unit's file. */
  imports: Set<string>;
  /** Every local name bound by a parameter, destructured or not. */
  paramBindings: Set<string>;
  /** Parameters that are plain identifiers (`input`, `id`, …). */
  paramNames: Set<string>;
  level: Level;
}

interface SourceInput {
  file: string;
  text: string;
}

// ─── AST helpers ──────────────────────────────────────────────────────────────

function isExported(node: ts.Node): boolean {
  if (!ts.canHaveModifiers(node)) return false;
  return (ts.getModifiers(node) ?? []).some(
    (m) => m.kind === ts.SyntaxKind.ExportKeyword,
  );
}

function lineOf(sf: ts.SourceFile, node: ts.Node): number {
  return sf.getLineAndCharacterOfPosition(node.getStart(sf)).line + 1;
}

function forEachDescendant(root: ts.Node, fn: (n: ts.Node) => void): void {
  const visit = (n: ts.Node): void => {
    fn(n);
    ts.forEachChild(n, visit);
  };
  visit(root);
}

/**
 * True when an identifier is a value reference, not a property name, an
 * object-literal key, or the name of a new declaration. `holderTypes.tenantId`
 * is a column, and `data.fieldDefinitions` is not the table.
 */
function isValueReference(id: ts.Identifier): boolean {
  const p = id.parent;
  if (ts.isPropertyAccessExpression(p) && p.name === id) return false;
  if (ts.isPropertyAssignment(p) && p.name === id) return false;
  if (ts.isVariableDeclaration(p) && p.name === id) return false;
  if (ts.isParameter(p) && p.name === id) return false;
  if (ts.isBindingElement(p)) return false;
  if (ts.isFunctionDeclaration(p) && p.name === id) return false;
  if (ts.isTypeReferenceNode(p) || ts.isQualifiedName(p)) return false;
  return true;
}

function collectBindingNames(name: ts.BindingName, into: Set<string>): void {
  if (ts.isIdentifier(name)) {
    into.add(name.text);
    return;
  }
  for (const el of name.elements) {
    if (!ts.isOmittedExpression(el)) collectBindingNames(el.name, into);
  }
}

/**
 * Local names that hold the tenant id: an identifier parameter whose name
 * contains `tenantId`, or a destructured `{ tenantId }` / `{ tenantId: t }`.
 */
function collectTenantNames(name: ts.BindingName, into: Set<string>): void {
  if (ts.isIdentifier(name)) {
    if (name.text.includes(TENANT_ID)) into.add(name.text);
    return;
  }
  for (const el of name.elements) {
    if (ts.isOmittedExpression(el)) continue;
    const key = el.propertyName ?? el.name;
    if (ts.isIdentifier(key) && key.text === TENANT_ID && ts.isIdentifier(el.name)) {
      into.add(el.name.text);
    } else {
      collectTenantNames(el.name, into);
    }
  }
}

function calleeIdentifier(call: ts.CallExpression): string | undefined {
  return ts.isIdentifier(call.expression) ? call.expression.text : undefined;
}

function isPredicateCall(node: ts.Node): node is ts.CallExpression {
  if (!ts.isCallExpression(node)) return false;
  const callee = node.expression;
  if (ts.isIdentifier(callee)) return PREDICATE_FUNCTIONS.has(callee.text);
  if (ts.isPropertyAccessExpression(callee)) {
    return PREDICATE_METHODS.has(callee.name.text);
  }
  return false;
}

function isSqlTemplate(node: ts.Node): node is ts.TaggedTemplateExpression {
  return (
    ts.isTaggedTemplateExpression(node) &&
    ts.isIdentifier(node.tag) &&
    node.tag.text === "sql"
  );
}

/** True when `child` is one of the arguments of `call` (not its callee). */
function isArgumentOf(child: ts.Node, call: ts.CallExpression): boolean {
  return call.arguments.some((arg) => arg === child);
}

/**
 * (a) anywhere inside the arguments of a predicate call, or (b) anywhere
 * inside a `sql` template.
 */
function isInPredicatePosition(node: ts.Node, boundary: ts.Node): boolean {
  let child: ts.Node = node;
  let current: ts.Node = node.parent;
  while (current && current !== boundary) {
    if (isPredicateCall(current) && isArgumentOf(child, current)) return true;
    if (isSqlTemplate(current) && current.template === child) return true;
    child = current;
    current = current.parent;
  }
  return false;
}

/**
 * The key a parameter mention is tracked under: `holderTypeId` for a bare
 * parameter, `input.holderId` for a property of one. Undefined for anything
 * that is not derived directly from a parameter.
 */
function paramKey(node: ts.Node, unit: Unit): string | undefined {
  if (ts.isIdentifier(node) && unit.paramBindings.has(node.text) && isValueReference(node)) {
    const p = node.parent;
    if (ts.isPropertyAccessExpression(p) && p.expression === node) {
      return `${node.text}.${p.name.text}`;
    }
    return node.text;
  }
  if (
    ts.isPropertyAccessExpression(node) &&
    ts.isIdentifier(node.expression) &&
    unit.paramBindings.has(node.expression.text)
  ) {
    return `${node.expression.text}.${node.name.text}`;
  }
  return undefined;
}

// ─── Unit collection ──────────────────────────────────────────────────────────

function makeUnit(
  sf: ts.SourceFile,
  file: string,
  imports: Set<string>,
  name: ts.Identifier,
  node: ts.FunctionLikeDeclaration,
  body: ts.Node,
  exported: boolean,
): Unit {
  const paramBindings = new Set<string>();
  const paramNames = new Set<string>();
  for (const param of node.parameters) {
    collectBindingNames(param.name, paramBindings);
    if (ts.isIdentifier(param.name)) paramNames.add(param.name.text);
  }
  return {
    file,
    name: name.text,
    line: lineOf(sf, name),
    exported,
    node,
    body,
    sf,
    imports,
    paramBindings,
    paramNames,
    level: 0,
  };
}

/**
 * Top-level function declarations and `const` arrow functions or function
 * expressions. Only exported ones are reported; the others still count as
 * delegation targets (rule 3). Overload signatures (no body) are skipped.
 */
function collectUnits(sf: ts.SourceFile, file: string): Unit[] {
  const imports = new Set<string>();
  for (const stmt of sf.statements) {
    const bindings = ts.isImportDeclaration(stmt) ? stmt.importClause?.namedBindings : undefined;
    if (bindings && ts.isNamedImports(bindings)) {
      bindings.elements.forEach((el) => imports.add(el.name.text));
    }
  }

  const units: Unit[] = [];
  for (const stmt of sf.statements) {
    if (ts.isFunctionDeclaration(stmt)) {
      if (stmt.name && stmt.body) {
        units.push(
          makeUnit(sf, file, imports, stmt.name, stmt, stmt.body, isExported(stmt)),
        );
      }
      continue;
    }

    if (ts.isVariableStatement(stmt)) {
      for (const decl of stmt.declarationList.declarations) {
        const init = decl.initializer;
        if (
          ts.isIdentifier(decl.name) &&
          init &&
          (ts.isArrowFunction(init) || ts.isFunctionExpression(init))
        ) {
          units.push(
            makeUnit(sf, file, imports, decl.name, init, init.body, isExported(stmt)),
          );
        }
      }
    }
  }

  return units;
}

// ─── Scope (rules 1–3) ────────────────────────────────────────────────────────

function ownLevel(unit: Unit): Level {
  const isTable = (n: ts.Identifier): boolean =>
    unit.imports.has(n.text) && !unit.paramBindings.has(n.text) && isValueReference(n);

  let level: Level = 0;
  forEachDescendant(unit.body, (n) => {
    if (!ts.isIdentifier(n) || !isTable(n)) return;
    if (INDIRECT_TENANT_TABLES.has(n.text)) level = 2;
    else if (DENORMALISED_TENANT_TABLES.has(n.text) && level < 2) level = 1;
  });
  return level;
}

type Resolver = (from: Unit, name: string) => Unit | undefined;

interface Context {
  resolve: Resolver;
  /** Memoised analysis result per unit; null means it passes. */
  results: Map<Unit, string | null>;
}

/** Resolves a callee name: same file first, then any exported unit. */
function makeResolver(units: Unit[]): Resolver {
  const exported = new Map<string, Unit>();
  for (const u of units) if (u.exported) exported.set(u.name, u);

  return (from, name) =>
    units.find((u) => u.file === from.file && u.name === name) ?? exported.get(name);
}

/** Calls in a unit's body that pass one of its parameters straight through. */
function forwardingCallees(unit: Unit, resolve: Resolver): Unit[] {
  const callees: Unit[] = [];
  forEachDescendant(unit.body, (n) => {
    if (!ts.isCallExpression(n)) return;
    const name = calleeIdentifier(n);
    if (!name) return;
    if (!n.arguments.some((arg) => paramKey(arg, unit) !== undefined)) return;
    const callee = resolve(unit, name);
    if (callee && callee !== unit) callees.push(callee);
  });
  return callees;
}

/** Own table references, then rule 3 to a fixed point. */
function assignLevels(units: Unit[], resolve: Resolver): void {
  for (const u of units) u.level = ownLevel(u);

  const edges = new Map(units.map((u) => [u, forwardingCallees(u, resolve)]));
  let changed = true;
  while (changed) {
    changed = false;
    for (const u of units) {
      for (const callee of edges.get(u) ?? []) {
        if (callee.level > u.level) {
          u.level = callee.level;
          changed = true;
        }
      }
    }
  }
}

// ─── Tenant analysis ──────────────────────────────────────────────────────────

/**
 * A call that takes over tenant scoping for the ids passed with the tenant:
 * a loader by naming convention, another exported DAL function in scope
 * (reported on its own), or a non-exported helper in scope that passes.
 */
function isScopedCall(call: ts.CallExpression, unit: Unit, ctx: Context): boolean {
  const name = calleeIdentifier(call);
  if (!name) return false;
  if (SCOPED_LOADER_PREFIXES.some((prefix) => name.startsWith(prefix))) return true;
  const callee = ctx.resolve(unit, name);
  if (!callee || callee === unit || callee.level === 0) return false;
  return callee.exported || analyse(callee, ctx) === null;
}

/**
 * Predicate clauses not nested in another one: each `where(...)`, join,
 * `eq`-family call or `sql` template that stands on its own.
 */
function outermostClauses(unit: Unit): ts.Node[] {
  const clauses: ts.Node[] = [];
  forEachDescendant(unit.body, (n) => {
    const isClause = isPredicateCall(n) || isSqlTemplate(n);
    if (isClause && !isInPredicatePosition(n, unit.node)) clauses.push(n);
  });
  return clauses;
}

/** The part of a clause that constrains: arguments, or the template. */
function clauseOperands(clause: ts.Node): ts.Node[] {
  if (ts.isCallExpression(clause)) return [...clause.arguments];
  if (ts.isTaggedTemplateExpression(clause)) return [clause.template];
  return [];
}

/** Memoised; a helper cycle resolves to "passes" rather than recursing. */
function analyse(unit: Unit, ctx: Context): string | null {
  const cached = ctx.results.get(unit);
  if (cached !== undefined) return cached;
  ctx.results.set(unit, null);
  const result = analyseUnit(unit, ctx);
  ctx.results.set(unit, result);
  return result;
}

function analyseUnit(unit: Unit, ctx: Context): string | null {
  if (unit.level === 0) return null;

  const tenantNames = new Set<string>();
  let hasTenantParam = false;
  for (const param of unit.node.parameters) {
    if (param.getText(unit.sf).includes(TENANT_ID)) {
      hasTenantParam = true;
      collectTenantNames(param.name, tenantNames);
    }
  }

  const occurrences: ts.Node[] = [];
  forEachDescendant(unit.body, (n) => {
    if (ts.isIdentifier(n) && tenantNames.has(n.text) && isValueReference(n)) {
      occurrences.push(n);
    } else if (
      ts.isPropertyAccessExpression(n) &&
      n.name.text === TENANT_ID &&
      ts.isIdentifier(n.expression) &&
      unit.paramNames.has(n.expression.text)
    ) {
      occurrences.push(n);
    }
  });

  const hasTenantAccess = occurrences.some((n) => ts.isPropertyAccessExpression(n));
  if (!hasTenantParam && !hasTenantAccess) return NO_TENANT_PARAM;
  if (unit.level === 1) return null;

  // (a) / (b): the tenant constrains a statement directly.
  if (occurrences.some((n) => isInPredicatePosition(n, unit.node))) return null;

  // (c): the tenant is handed to scoped calls, which vouch for the ids passed
  // with it — and only for those.
  const scopedCalls = occurrences
    .map((n) => n.parent)
    .filter(
      (p): p is ts.CallExpression =>
        ts.isCallExpression(p) && isScopedCall(p, unit, ctx),
    );
  if (scopedCalls.length === 0) return NO_PREDICATE;

  const covered = new Set<string>();
  for (const call of scopedCalls) {
    for (const arg of call.arguments) {
      const key = paramKey(arg, unit);
      if (key) covered.add(key);
    }
  }

  const uncovered = new Set<string>();
  for (const clause of outermostClauses(unit)) {
    const mentioned = new Set<string>();
    for (const operand of clauseOperands(clause)) {
      forEachDescendant(operand, (n) => {
        if (ts.isIdentifier(n)) {
          const key = paramKey(n, unit);
          if (key) mentioned.add(key);
        }
      });
    }
    if (mentioned.size > 0 && ![...mentioned].some((k) => covered.has(k))) {
      mentioned.forEach((k) => uncovered.add(k));
    }
  }

  if (uncovered.size > 0) {
    return `${[...uncovered].sort().join(", ")} used in a predicate without tenantId`;
  }
  return null;
}

function analyseSources(sources: SourceInput[]): Finding[] {
  const units = sources.flatMap(({ file, text }) =>
    collectUnits(ts.createSourceFile(file, text, ts.ScriptTarget.Latest, true), file),
  );
  const ctx: Context = { resolve: makeResolver(units), results: new Map() };
  assignLevels(units, ctx.resolve);

  const findings: Finding[] = [];
  for (const unit of units) {
    if (!unit.exported) continue;
    const reason = analyse(unit, ctx);
    if (reason) findings.push({ file: unit.file, line: unit.line, name: unit.name, reason });
  }
  return findings;
}

// ─── Allow-list ───────────────────────────────────────────────────────────────

/** Parses `<relative path>#<function name>  # <reason>` lines. */
function readAllowList(): Set<string> {
  const entries = new Set<string>();
  if (!fs.existsSync(ALLOW_FILE)) return entries;

  for (const raw of fs.readFileSync(ALLOW_FILE, "utf8").split("\n")) {
    const line = raw.replace(/\s+#.*$/, "").trim();
    if (!line || line.startsWith("#")) continue;
    entries.add(line);
  }
  return entries;
}

// ─── Self-test ────────────────────────────────────────────────────────────────

interface Fixture {
  label: string;
  source: string;
  /** Expected reason per exported function; null means no warning. */
  expect: Record<string, string | null>;
}

const FIXTURES: Fixture[] = [
  {
    label: "table referenced without a tenantId parameter",
    source: `
      export async function listFields(holderTypeId: string) {
        return db.select().from(fieldDefinitions)
          .where(eq(fieldDefinitions.holderTypeId, holderTypeId));
      }`,
    expect: { listFields: NO_TENANT_PARAM },
  },
  {
    label: "tenantId only written into .values()",
    source: `
      export async function setSummary(holderTypeId: string, tenantId: string) {
        await db.delete(holderTypeSummaryFields)
          .where(eq(holderTypeSummaryFields.holderTypeId, holderTypeId));
        return db.insert(holderTypeSummaryFields).values({ tenantId, holderTypeId });
      }`,
    expect: { setSummary: NO_PREDICATE },
  },
  {
    label: "tenantId in a where(and(eq(...))) predicate",
    source: `
      export async function getField(id: string, tenantId: string) {
        return db.select().from(fieldDefinitions)
          .innerJoin(holderTypes, eq(holderTypes.id, fieldDefinitions.holderTypeId))
          .where(and(eq(x.id, id), eq(holderTypes.tenantId, tenantId)));
      }`,
    expect: { getField: null },
  },
  {
    label: "tenantId inside exists(...)",
    source: `
      export const deactivateRule = async (tenantId: string, id: string) =>
        db.update(scanValidations).set({ isActive: false }).where(and(
          eq(scanValidations.id, id),
          exists(db.select().from(holderTypes).where(and(
            eq(holderTypes.id, scanValidations.holderTypeId),
            eq(holderTypes.tenantId, tenantId),
          ))),
        ));`,
    expect: { deactivateRule: null },
  },
  {
    label: "the column holderTypes.tenantId is not the tenant expression",
    source: `
      export async function relink(tenantId: string, holderTypeId: string, other: string) {
        await db.select().from(holderTypeDesigns).where(eq(holderTypes.tenantId, other));
        return db.insert(holderTypeDesigns).values({ tenantId, holderTypeId });
      }`,
    expect: { relink: NO_PREDICATE },
  },
  {
    label: "input.tenantId in a sql template; out-of-scope units",
    source: `
      export async function countValues(input: CountInput) {
        return db.execute(sql\`select count(*) from \${fieldValues} where tenant_id = \${input.tenantId}\`);
      }
      export async function noTables(id: string) {
        return db.select().from(departureFeedback).where(eq(departureFeedback.id, id));
      }
      export async function propertyNamedLikeTable(tenantId: string, data: Input) {
        await db.insert(holderTypes).values({ tenantId, name: data.name });
        return { fieldDefinitions: data.fieldDefinitions };
      }
      async function notExported(id: string) {
        return db.select().from(fieldDefinitions).where(eq(fieldDefinitions.id, id));
      }`,
    expect: {
      countValues: null,
      noTables: null,
      propertyNamedLikeTable: null,
      notExported: null,
    },
  },
  {
    label: "a loader vouches only for the ids passed with the tenant",
    source: `
      export async function withLoader(holderTypeId: string, tenantId: string) {
        await getHolderTypeById(holderTypeId, tenantId);
        return db.select().from(fieldDefinitions).where(eq(fieldDefinitions.holderTypeId, holderTypeId));
      }
      export async function insertAfterAssert(holderTypeId: string, tenantId: string, data: Input) {
        await assertHolderTypeInTenant(holderTypeId, tenantId);
        return db.insert(fieldDefinitions).values({ holderTypeId, name: data.name });
      }
      export async function loaderForAnotherId(tenantId: string, designId: string, holderTypeId: string) {
        const design = await getCardDesignById(tenantId, designId);
        await db.select().from(holderTypeDesigns)
          .where(and(eq(holderTypeDesigns.holderTypeId, holderTypeId), eq(holderTypeDesigns.kind, design.kind)));
        return db.insert(holderTypeDesigns).values({ tenantId, holderTypeId, cardDesignId: designId });
      }`,
    expect: {
      withLoader: null,
      insertAfterAssert: null,
      loaderForAnotherId: "holderTypeId used in a predicate without tenantId",
    },
  },
  {
    label: "delegation carries scope, and handing tenantId on counts",
    source: `
      export async function updateField(id: string, data: Patch) {
        return db.update(fieldDefinitions).set(data).where(eq(fieldDefinitions.id, id));
      }
      export async function deactivateField(id: string) {
        return updateField(id, { isActive: false });
      }
      export async function updateRule(id: string, tenantId: string, data: Patch) {
        return db.update(scanValidations).set(data)
          .where(and(eq(scanValidations.id, id), holderTypeScope(tenantId)));
      }
      export async function deactivateRule(id: string, tenantId: string) {
        return updateRule(id, tenantId, { isActive: false });
      }
      export async function createType(tenantId: string, data: Input) {
        const [type] = await db.insert(holderTypes).values({ tenantId, name: data.name }).returning();
        await updateField(type.id, {});
        return type;
      }`,
    expect: {
      updateField: NO_TENANT_PARAM,
      deactivateField: NO_TENANT_PARAM,
      updateRule: null,
      deactivateRule: null,
      createType: null,
    },
  },
  {
    label: "a parameter named like a table is not the table",
    source: `
      export function countHolders(holders: Holder[], fieldValues: Value[]) {
        return holders.length + fieldValues.length;
      }`,
    expect: { countHolders: null },
  },
  {
    label: "handing tenantId to a non-exported helper counts only if the helper passes",
    source: `
      function whereTenant(tenantId: string) {
        return eq(actionLogs.tenantId, tenantId);
      }
      function leakyHelper(tenantId: string, holderTypeId: string) {
        return db.insert(holderTypeSummaryFields).values({ tenantId, holderTypeId });
      }
      export async function history(tenantId: string, holderTypeId: string) {
        await db.select().from(fieldDefinitions).where(whereTenant(tenantId));
        return getSummaryRows(holderTypeId);
      }
      export async function replaceSummary(tenantId: string, holderTypeId: string) {
        return leakyHelper(tenantId, holderTypeId);
      }`,
    expect: { history: null, replaceSummary: NO_PREDICATE },
  },
  {
    label: "a table with its own tenant_id needs the parameter only",
    source: `
      export async function getLogs(holderId: string) {
        return db.select().from(actionLogs).where(eq(actionLogs.holderId, holderId));
      }
      export async function logEntry(input: LogInput) {
        return db.insert(actionLogs).values({ tenantId: input.tenantId, holderId: input.holderId });
      }`,
    expect: { getLogs: NO_TENANT_PARAM, logEntry: null },
  },
];

/** Every fixture sees the schema tables as imports, like a real DAL file. */
const FIXTURE_IMPORTS = `import { ${[
  ...INDIRECT_TENANT_TABLES,
  ...DENORMALISED_TENANT_TABLES,
  "holderTypes",
  "holders",
  "departureFeedback",
].join(", ")} } from "@/lib/db/schema";`;

function runSelfTest(): number {
  for (const fixture of FIXTURES) {
    const text = `${FIXTURE_IMPORTS}\n${fixture.source}`;
    const findings = analyseSources([{ file: "fixture.ts", text }]);
    for (const [name, expected] of Object.entries(fixture.expect)) {
      const actual = findings.find((f) => f.name === name)?.reason ?? null;
      if (actual !== expected) {
        console.log(
          `self-test: FAIL "${fixture.label}" — ${name}: expected ${expected ?? "no warning"}, got ${actual ?? "no warning"}`,
        );
        return 1;
      }
    }
  }
  console.log("self-test: ok");
  return 0;
}

// ─── Main ─────────────────────────────────────────────────────────────────────

function main(argv: string[]): number {
  if (argv.includes("--self-test")) return runSelfTest();
  const strict = argv.includes("--strict");

  const sources = fs
    .readdirSync(DAL_DIR)
    .filter((f) => f.endsWith(".ts") && !SKIPPED_FILES.has(f))
    .sort()
    .map((f) => {
      const file = path.posix.join(DAL_DIR, f);
      return { file, text: fs.readFileSync(file, "utf8") };
    });

  const allow = readAllowList();
  let warned = 0;
  let allowed = 0;

  for (const f of analyseSources(sources)) {
    if (allow.has(`${f.file}#${f.name}`)) {
      allowed++;
      continue;
    }
    warned++;
    console.log(`WARN dal-tenant ${f.file}:${f.line} ${f.name}: ${f.reason}`);
  }

  console.log(`dal-tenant-check: ${warned} warn, ${allowed} allowed`);
  return strict && warned > 0 ? 1 : 0;
}

process.exit(main(process.argv.slice(2)));
