export type ConstraintVerdict = "pass" | "violation" | "unsure";

export type CheckerConstraint = {
  id: string;
  text: string;
  deductionTenths: number;
};

export type CheckerInput = {
  solution: string;
  statement: string;
  source: string;
  constraints: CheckerConstraint[];
};

export type EvidenceLine = {
  line: number;
  text: string;
};

export type ConstraintEvaluation = {
  constraintId: string;
  verdict: ConstraintVerdict;
  source: "hard-rule";
  evidence: EvidenceLine[];
};

export type CheckerOutput = {
  solution: string;
  evaluations: ConstraintEvaluation[];
};

export type HardRuleRoute =
  | { kind: "semantic"; constraintId: string }
  | ({ kind: "hard-rule" } & Omit<ConstraintEvaluation, "source">);

type Token = {
  value: string;
  line: number;
};

type Scope = { parent?: Scope };

type LexicalFacts = {
  namespaceAliases: Map<string, string>;
  imports: Array<{
    path: string;
    terminal?: string;
    index: number;
    scope: Scope;
  }>;
  aliases: Array<{ name: string; target: string; index: number; scope: Scope }>;
  bindings: Array<{ name: string; scope: Scope }>;
  scopeAt: Scope[];
  macros: Map<string, Token[]>;
  namespaces: Array<string | undefined>;
};

function isIdentifierStart(character: string): boolean {
  const code = character.charCodeAt(0);
  return (
    character === "_" ||
    (code >= 65 && code <= 90) ||
    (code >= 97 && code <= 122)
  );
}

function isIdentifierPart(character: string): boolean {
  const code = character.charCodeAt(0);
  return isIdentifierStart(character) || (code >= 48 && code <= 57);
}

function countLines(text: string): number {
  let count = 0;
  for (const character of text) {
    if (character === "\n") {
      count += 1;
    }
  }
  return count;
}

function skipQuoted(source: string, start: number, quote: string): number {
  let index = start + 1;
  while (index < source.length) {
    if (source[index] === "\\") {
      index += 2;
    } else if (source[index] === quote) {
      return index + 1;
    } else {
      index += 1;
    }
  }
  return source.length;
}

function skipRawString(source: string, start: number): number | undefined {
  const opening = source.indexOf("(", start + 2);
  if (opening === -1) {
    return undefined;
  }
  const delimiter = source.slice(start + 2, opening);
  if (delimiter.length > 16) {
    return undefined;
  }
  for (const character of delimiter) {
    if (
      character === " " ||
      character === "\\" ||
      character === "(" ||
      character === ")" ||
      character === "\t" ||
      character === "\r" ||
      character === "\n"
    ) {
      return undefined;
    }
  }
  const closing = `)${delimiter}"`;
  const closeAt = source.indexOf(closing, opening + 1);
  return closeAt === -1 ? source.length : closeAt + closing.length;
}

function tokenize(source: string): Token[] {
  const tokens: Token[] = [];
  let index = 0;
  let line = 1;

  while (index < source.length) {
    const character = source[index] ?? "";
    const next = source[index + 1] ?? "";

    if (character === "\n") {
      line += 1;
      index += 1;
      continue;
    }
    if (character === "\r" || character === " " || character === "\t") {
      index += 1;
      continue;
    }
    if (character === "/" && next === "/") {
      const end = source.indexOf("\n", index + 2);
      index = end === -1 ? source.length : end;
      continue;
    }
    if (character === "/" && next === "*") {
      const end = source.indexOf("*/", index + 2);
      const after = end === -1 ? source.length : end + 2;
      line += countLines(source.slice(index, after));
      index = after;
      continue;
    }
    if (character === "R" && next === '"') {
      const after = skipRawString(source, index);
      if (after !== undefined) {
        line += countLines(source.slice(index, after));
        index = after;
        continue;
      }
    }
    if (character === '"' || character === "'") {
      const after = skipQuoted(source, index, character);
      line += countLines(source.slice(index, after));
      index = after;
      continue;
    }
    if (isIdentifierStart(character)) {
      const tokenLine = line;
      const start = index;
      index += 1;
      while (index < source.length && isIdentifierPart(source[index] ?? "")) {
        index += 1;
      }
      tokens.push({ value: source.slice(start, index), line: tokenLine });
      continue;
    }
    if (character === ":" && next === ":") {
      tokens.push({ value: "::", line });
      index += 2;
      continue;
    }
    tokens.push({ value: character, line });
    index += 1;
  }

  return tokens;
}

function parseBanNames(text: string): string[] | undefined {
  if (!text.startsWith("Do not use ") && !text.startsWith("Do not call ")) {
    return undefined;
  }
  const names: string[] = [];
  let index = 0;
  while (index < text.length) {
    const open = text.indexOf("`", index);
    if (open === -1) {
      break;
    }
    const close = text.indexOf("`", open + 1);
    if (close === -1) {
      return undefined;
    }
    const name = text.slice(open + 1, close);
    if (name.length === 0) {
      return undefined;
    }
    names.push(name);
    index = close + 1;
  }
  return names.length === 0 ? undefined : names;
}

function qualifiedNameParts(name: string): string[] | undefined {
  const parts = name.split("::");
  if (
    parts.length === 0 ||
    parts.some(
      (part) =>
        !isIdentifierStart(part[0] ?? "") ||
        [...part].some((character) => !isIdentifierPart(character)),
    )
  ) {
    return undefined;
  }
  return parts;
}

function matchesName(
  tokens: Token[],
  index: number,
  parts: string[],
  aliases: Map<string, string>,
): { terminal: Token; next: number } | undefined {
  const qualifier = tokens[index - 2]?.value;
  if (
    tokens[index - 1]?.value === "::" &&
    qualifier &&
    (/^[a-zA-Z_][a-zA-Z_0-9]*$/u.test(qualifier) || qualifier === ">") &&
    !["return", "throw", "new", "using", "typename"].includes(qualifier)
  ) {
    return undefined;
  }
  let cursor = index;
  for (let partIndex = 0; partIndex < parts.length; partIndex += 1) {
    const actual = tokens[cursor]?.value;
    const expected = parts[partIndex];
    if (
      actual !== expected &&
      !(partIndex === 0 && aliases.get(actual ?? "") === expected)
    ) {
      return undefined;
    }
    cursor += 1;
    if (partIndex < parts.length - 1) {
      if (tokens[cursor]?.value !== "::") {
        return undefined;
      }
      cursor += 1;
    }
  }
  return { terminal: tokens[cursor - 1]!, next: cursor };
}

function lexicalFacts(tokens: Token[]): LexicalFacts {
  const namespaceAliases = new Map<string, string>();
  const imports: LexicalFacts["imports"] = [];
  const aliases: LexicalFacts["aliases"] = [];
  const bindings: LexicalFacts["bindings"] = [];
  const scopeAt: Scope[] = [];
  const rootScope: Scope = {};
  let block = rootScope;
  const nestedBindings = new Map<number, string>();
  const macros = new Map<string, Token[]>();
  const namespaces: Array<string | undefined> = [];
  const scopes: Array<string | undefined> = [];

  for (let index = 0; index < tokens.length; index += 1) {
    const token = tokens[index]!;
    namespaces.push([...scopes].reverse().find((scope) => scope !== undefined));
    const scope = block;
    scopeAt.push(scope);
    if (token.value === "using" || token.value === "namespace") {
      const start =
        token.value === "using" && tokens[index + 1]?.value === "namespace"
          ? index + 2
          : index + 1;
      const first = tokens[start]?.value;
      if (first && isIdentifierStart(first[0]!)) {
        const path = [first];
        let end = start + 1;
        while (
          tokens[end]?.value === "::" &&
          tokens[end + 1] &&
          isIdentifierStart(tokens[end + 1]!.value[0]!)
        ) {
          path.push(tokens[end + 1]!.value);
          end += 2;
        }
        if (token.value === "using" && tokens[end]?.value === ";") {
          if (start === index + 2)
            imports.push({ path: path.join("::"), index, scope });
          else if (path.length > 1)
            imports.push({
              path: path.join("::"),
              terminal: path.at(-1)!,
              index,
              scope,
            });
        }
        if (
          token.value === "namespace" &&
          tokens[end]?.value === "=" &&
          tokens[end + 1]
        ) {
          const target = tokens[end + 1]!.value;
          if (tokens[end + 2]?.value === ";") {
            aliases.push({ name: first, target, index, scope });
            if (!scope.parent) namespaceAliases.set(first, target);
          }
          bindings.push({ name: first, scope });
        }
        if (token.value === "namespace" && tokens[end]?.value === "{") {
          bindings.push({ name: first, scope });
          if (path.length > 1) nestedBindings.set(end, path[1]!);
        }
      }
    }
    if (
      token.value === "#" &&
      tokens[index + 1]?.value === "define" &&
      tokens[index + 2] !== undefined
    ) {
      const name = tokens[index + 2]!;
      const replacement: Token[] = [];
      for (
        let cursor = index + 3;
        tokens[cursor]?.line === token.line;
        cursor += 1
      ) {
        replacement.push(tokens[cursor]!);
      }
      macros.set(name.value, replacement);
    }
    if (token.value === "{") {
      block = { parent: block };
      const nested = nestedBindings.get(index);
      if (nested) bindings.push({ name: nested, scope: block });
      scopes.push(
        tokens[index - 2]?.value === "namespace"
          ? tokens[index - 1]?.value
          : undefined,
      );
    }
    if (token.value === "}") {
      scopes.pop();
      block = block.parent ?? rootScope;
    }
  }
  return {
    namespaceAliases,
    imports,
    aliases,
    bindings,
    scopeAt,
    macros,
    namespaces,
  };
}

function scopeContains(scope: Scope, inner: Scope): boolean {
  for (
    let current: Scope | undefined = inner;
    current;
    current = current.parent
  ) {
    if (current === scope) return true;
  }
  return false;
}

function isBannedUse(
  tokens: Token[],
  index: number,
  match: { terminal: Token; next: number },
): boolean {
  const next = tokens[match.next]?.value;
  if (next === "(" || next === "<") return true;
  return ["for", "while", "do", "goto", "new", "delete", "return"].includes(
    tokens[index]!.value,
  );
}

function isPreprocessorToken(tokens: Token[], index: number): boolean {
  const line = tokens[index]!.line;
  for (
    let cursor = index;
    cursor >= 0 && tokens[cursor]!.line === line;
    cursor -= 1
  ) {
    if (tokens[cursor]!.value === "#") return true;
  }
  return false;
}

function isDeclaredFunction(
  tokens: Token[],
  facts: LexicalFacts,
  index: number,
  terminal: string,
): boolean {
  const namespace = facts.namespaces[index];
  for (let cursor = 0; cursor < tokens.length; cursor += 1) {
    if (
      tokens[cursor]?.value === terminal &&
      tokens[cursor + 1]?.value === "(" &&
      facts.namespaces[cursor] === namespace &&
      ["void", "int", "auto", "long", "char", "bool"].includes(
        tokens[cursor - 1]?.value ?? "",
      )
    ) {
      return true;
    }
  }
  return false;
}

function hasRelevantMacro(
  tokens: Token[],
  facts: LexicalFacts,
  parts: string[],
): boolean {
  for (const [name, replacement] of facts.macros) {
    const match = replacement.findIndex((_, index) =>
      matchesName(replacement, index, parts, facts.namespaceAliases),
    );
    if (
      match !== -1 &&
      tokens.some(
        (token, index) =>
          token.value === name &&
          tokens[index + 1]?.value === "(" &&
          !isPreprocessorToken(tokens, index),
      )
    ) {
      return true;
    }
  }
  return false;
}

function macroViolation(
  tokens: Token[],
  facts: LexicalFacts,
  parts: string[],
): Token | undefined {
  for (const [name, replacement] of facts.macros) {
    const invoked = tokens.some(
      (token, index) =>
        token.value === name &&
        tokens[index + 1]?.value === "(" &&
        !isPreprocessorToken(tokens, index),
    );
    if (!invoked) continue;

    for (let index = 0; index < replacement.length; index += 1) {
      const match = matchesName(
        replacement,
        index,
        parts,
        facts.namespaceAliases,
      );
      if (match !== undefined && isBannedUse(replacement, index, match)) {
        return tokens.find(
          (token, tokenIndex) =>
            token.value === name && isPreprocessorToken(tokens, tokenIndex),
        );
      }
    }
  }
  return undefined;
}

/** Recognize direct object aliases in preprocessor order without expanding C++. */
function directMacroCalls(tokens: Token[]): Map<number, string> {
  const definitions = new Map<string, string[] | null>();
  const calls = new Map<number, string>();
  let depth = 0;
  for (let index = 0; index < tokens.length; index++) {
    const token = tokens[index]!;
    if (token.value === "#" && tokens[index - 1]?.line !== token.line) {
      let end = index + 1;
      let line = token.line;
      while (
        tokens[end]?.line === line ||
        (tokens[end - 1]?.value === "\\" && tokens[end]?.line === line + 1)
      ) {
        line = tokens[end]!.line;
        end++;
      }
      const directive =
        tokens[index + 1]?.line === token.line
          ? tokens[index + 1]?.value
          : undefined;
      const name =
        tokens[index + 2]?.line === token.line
          ? tokens[index + 2]?.value
          : undefined;
      if (directive === "if" || directive === "ifdef" || directive === "ifndef")
        depth++;
      if (directive === "endif") depth = Math.max(0, depth - 1);
      if (name && (directive === "define" || directive === "undef")) {
        if (directive === "undef" && depth === 0) definitions.delete(name);
        else {
          const replacement = tokens
            .slice(index + 3, end)
            .map((item) => item.value);
          if (replacement[0] === "::") replacement.shift();
          const parts = qualifiedNameParts(replacement.join(""));
          const exactPath =
            parts &&
            replacement.length === parts.length * 2 - 1 &&
            parts.every((part, offset) => replacement[offset * 2] === part);
          definitions.set(name, depth === 0 && exactPath ? parts : null);
        }
      }
      index = end - 1;
      continue;
    }
    const target = definitions.get(token.value);
    if (
      depth === 0 &&
      target &&
      target.length > 1 &&
      tokens[index + 1]?.value === "(" &&
      !["::", ".", ">"].includes(tokens[index - 1]?.value ?? "") &&
      target.every((part) => !definitions.has(part))
    )
      calls.set(index, target.join("::"));
  }
  return calls;
}

function evaluateBanList(
  tokens: Token[],
  sourceLines: string[],
  names: string[],
  banReferences: boolean,
): Pick<ConstraintEvaluation, "verdict" | "evidence"> {
  const facts = lexicalFacts(tokens);
  const objectMacroCalls = directMacroCalls(tokens);
  let uncertain = false;
  for (const name of names) {
    const parts = qualifiedNameParts(name);
    if (parts === undefined) {
      uncertain = true;
      continue;
    }
    for (let index = 0; index < tokens.length; index += 1) {
      if (isPreprocessorToken(tokens, index)) continue;
      const scope = facts.scopeAt[index]!;
      const first = tokens[index]!.value;
      if (first !== parts[0] && tokens[index + 1]?.value !== "::") continue;
      const alias = facts.aliases.findLast(
        (entry) =>
          entry.name === first &&
          entry.index < index &&
          scopeContains(entry.scope, scope),
      );
      const match = matchesName(
        tokens,
        index,
        parts,
        alias ? new Map([[first, alias.target]]) : new Map(),
      );
      if (match && !banReferences) {
        const assignment =
          tokens[index - 1]?.value === "&" ? index - 2 : index - 1;
        const local = tokens[assignment - 1]?.value;
        if (
          tokens[assignment]?.value === "=" &&
          local &&
          tokens.some(
            (token, later) =>
              later > match.next &&
              token.value === local &&
              tokens[later + 1]?.value === "(" &&
              scopeContains(scope, facts.scopeAt[later]!),
          )
        ) {
          // Function pointer flow and later rebinding need more analysis.
          uncertain = true;
        }
      }
      if (
        match &&
        tokens[index - 1]?.value !== "::" &&
        facts.bindings.some(
          (binding) =>
            binding.name === first &&
            binding.scope.parent &&
            scopeContains(binding.scope, scope),
        ) &&
        (!alias ||
          (alias.target === parts[0] &&
            facts.bindings.some(
              (binding) =>
                binding.name === alias.target &&
                binding.scope.parent &&
                scopeContains(binding.scope, scope),
            )))
      ) {
        uncertain = true;
        continue;
      }
      if (
        match !== undefined &&
        (isBannedUse(tokens, index, match) ||
          (banReferences && parts.length > 1))
      ) {
        return {
          verdict: "violation",
          evidence: [
            {
              line: match.terminal.line,
              text: sourceLines[match.terminal.line - 1] ?? "",
            },
          ],
        };
      }
    }
    const root = parts[0]!;
    const terminal = parts.at(-1)!;
    for (let index = 0; index < tokens.length; index += 1) {
      if (
        isPreprocessorToken(tokens, index) ||
        tokens[index]?.value !== terminal ||
        ["::", ".", ">"].includes(tokens[index - 1]?.value ?? "")
      )
        continue;
      const scope = facts.scopeAt[index]!;
      const imported = facts.imports.some(
        (entry) =>
          entry.index < index &&
          scopeContains(entry.scope, scope) &&
          (entry.terminal
            ? entry.path === parts.join("::")
            : entry.path === parts.slice(0, -1).join("::")),
      );
      if (parts.length > 1 && !imported) continue;
      const match = { terminal: tokens[index]!, next: index + 1 };
      if (
        !isBannedUse(tokens, index, match) &&
        !(banReferences && imported && parts.length > 1)
      )
        continue;
      if (
        facts.namespaces[index] !== undefined &&
        facts.namespaces[index] !== root
      ) {
        if (isDeclaredFunction(tokens, facts, index, terminal)) continue;
        uncertain = true;
        continue;
      }
      if (isDeclaredFunction(tokens, facts, index, terminal)) {
        uncertain = true;
        continue;
      }
      return {
        verdict: "violation",
        evidence: [
          {
            line: match.terminal.line,
            text: sourceLines[match.terminal.line - 1] ?? "",
          },
        ],
      };
    }
    for (const [index, target] of objectMacroCalls) {
      if (
        target !== name ||
        facts.bindings.some(
          (binding) =>
            binding.name === root &&
            scopeContains(binding.scope, facts.scopeAt[index]!),
        )
      )
        continue;
      const { line } = tokens[index]!;
      return {
        verdict: "violation",
        evidence: [{ line, text: sourceLines[line - 1] ?? "" }],
      };
    }
    const macroEvidence = macroViolation(tokens, facts, parts);
    if (macroEvidence !== undefined) {
      return {
        verdict: "violation",
        evidence: [
          {
            line: macroEvidence.line,
            text: sourceLines[macroEvidence.line - 1] ?? "",
          },
        ],
      };
    }
    if (hasRelevantMacro(tokens, facts, parts)) {
      uncertain = true;
    }
  }
  return uncertain
    ? { verdict: "unsure", evidence: [] }
    : { verdict: "pass", evidence: [] };
}

export function routeHardRules(input: CheckerInput): HardRuleRoute[] {
  const tokens = tokenize(input.source);
  const sourceLines = input.source
    .split("\n")
    .map((line) => line.replace(/\r$/, ""));
  return input.constraints.map((constraint) => {
    const names = parseBanNames(constraint.text);
    if (names === undefined) {
      if (!/^Do not (use|call)\b/u.test(constraint.text)) {
        return { kind: "semantic", constraintId: constraint.id };
      }
      return {
        kind: "hard-rule",
        constraintId: constraint.id,
        verdict: "unsure",
        evidence: [],
      };
    }
    return {
      kind: "hard-rule",
      constraintId: constraint.id,
      ...evaluateBanList(
        tokens,
        sourceLines,
        names,
        constraint.text.startsWith("Do not use "),
      ),
    };
  });
}

export function evaluateHardRules(input: CheckerInput): CheckerOutput {
  return {
    solution: input.solution,
    evaluations: routeHardRules(input).map((route) => ({
      constraintId: route.constraintId,
      verdict: route.kind === "hard-rule" ? route.verdict : "unsure",
      evidence: route.kind === "hard-rule" ? route.evidence : [],
      source: "hard-rule",
    })),
  };
}
