/* Generated from src/ by npm run build. */

// src/core.js
var NODE_WIDTH = 166;
var NODE_HEIGHT = 66;
var MIN_SCALE = 0.45;
var MAX_SCALE = 1.6;
var DEFAULT_SCALE = 0.85;
var SUPPORTED_PROTOCOL_VERSION = 1;
var COLUMN_GAP = 34;
var ROW_GAP = 34;
var LAYOUT_PAD = 40;
var TOP_SAFE_AREA = 24;
var BOTTOM_SAFE_AREA = 54;
var HORIZONTAL_SAFE_AREA = 24;
var ROLES = /* @__PURE__ */ new Set(["user", "assistant"]);
function requiredString(value, field) {
  if (typeof value !== "string" || !value) throw new Error(`conversation_tree_invalid_${field}`);
  return value;
}
function optionalId(value, field) {
  if (value === null) return null;
  return requiredString(value, field);
}
function validateMessage(value, index) {
  if (!value || typeof value !== "object" || Array.isArray(value)) {
    throw new Error(`conversation_tree_invalid_message_${index}`);
  }
  const role = requiredString(value.role, `role_${index}`);
  if (!ROLES.has(role)) throw new Error(`conversation_tree_invalid_role_${index}`);
  if (!Number.isFinite(value.timestamp)) throw new Error(`conversation_tree_invalid_timestamp_${index}`);
  if (typeof value.text !== "string" || typeof value.thought !== "string" || typeof value.active !== "boolean") {
    throw new Error(`conversation_tree_invalid_content_${index}`);
  }
  return {
    ...value,
    entryId: requiredString(value.entryId, `entry_id_${index}`),
    parentId: optionalId(value.parentId, `parent_id_${index}`),
    branchGroupId: optionalId(value.branchGroupId, `branch_group_id_${index}`),
    role
  };
}
function assertUniqueIds(messages) {
  const ids = /* @__PURE__ */ new Set();
  for (const message of messages) {
    if (ids.has(message.entryId)) throw new Error(`conversation_tree_duplicate_id: ${message.entryId}`);
    ids.add(message.entryId);
  }
  return ids;
}
function resolvedParent(message, ids) {
  if (message.parentId && ids.has(message.parentId)) return message.parentId;
  if (message.branchGroupId && ids.has(message.branchGroupId)) return message.branchGroupId;
  if (message.parentId || message.branchGroupId) {
    throw new Error(`conversation_tree_parent_missing: ${message.entryId}`);
  }
  return null;
}
function assertAcyclic(parentById) {
  const complete = /* @__PURE__ */ new Set();
  for (const entryId of parentById.keys()) {
    if (complete.has(entryId)) continue;
    const visiting = /* @__PURE__ */ new Set();
    let current = entryId;
    while (current && !complete.has(current)) {
      if (visiting.has(current)) throw new Error(`conversation_tree_cycle: ${current}`);
      visiting.add(current);
      current = parentById.get(current);
    }
    for (const visited of visiting) complete.add(visited);
  }
}
function parentMap(messages) {
  const ids = assertUniqueIds(messages);
  const result = /* @__PURE__ */ new Map();
  for (const message of messages) {
    const parent = resolvedParent(message, ids);
    if (parent === message.entryId) throw new Error(`conversation_tree_cycle: ${message.entryId}`);
    if (parent) result.set(message.entryId, parent);
  }
  assertAcyclic(result);
  return result;
}
function validateTree(value) {
  if (!value || typeof value !== "object" || Array.isArray(value) || !Array.isArray(value.messages)) {
    throw new Error("conversation_tree_invalid_snapshot");
  }
  if (value.protocolVersion !== SUPPORTED_PROTOCOL_VERSION) {
    throw new Error(`conversation_tree_unsupported_protocol: ${String(value.protocolVersion)}`);
  }
  const messages = value.messages.map(validateMessage);
  parentMap(messages);
  const activeLeafId2 = value.activeLeafId === null ? null : optionalId(value.activeLeafId, "active_leaf_id");
  if (activeLeafId2 && !messages.some((message) => message.entryId === activeLeafId2)) {
    throw new Error(`conversation_tree_active_leaf_missing: ${activeLeafId2}`);
  }
  return {
    ...value,
    sessionId: requiredString(value.sessionId, "session_id"),
    messages,
    activeLeafId: activeLeafId2
  };
}
function activeLeafId(messages, preferred) {
  if (preferred && messages.some((message) => message.entryId === preferred)) return preferred;
  return messages.filter((message) => message.active).at(-1)?.entryId ?? null;
}
function treePath(messages, entryId) {
  const parents = parentMap(messages);
  const byId = new Map(messages.map((message) => [message.entryId, message]));
  const path = [];
  let current = byId.get(entryId);
  while (current) {
    path.unshift(current);
    current = byId.get(parents.get(current.entryId));
  }
  return path;
}
function activePath(messages, preferred) {
  const leaf = activeLeafId(messages, preferred);
  return leaf ? treePath(messages, leaf) : [];
}
function nearestUserParent(message, parents, byId) {
  let parentId = parents.get(message.entryId);
  while (parentId) {
    const parent = byId.get(parentId);
    if (!parent) throw new Error(`conversation_tree_parent_missing: ${message.entryId}`);
    if (parent.role === "user") return parent.entryId;
    parentId = parents.get(parent.entryId);
  }
  return null;
}
function visibleMessages(messages, showAgentMessages) {
  const parents = parentMap(messages);
  if (showAgentMessages) return [...messages];
  const byId = new Map(messages.map((message) => [message.entryId, message]));
  return messages.filter((message) => message.role === "user").map((message) => {
    const parentId = nearestUserParent(message, parents, byId);
    return { ...message, parentId, branchGroupId: parentId };
  });
}
function resolveDepth(entryId, parents, depths) {
  const trail = [];
  let current = entryId;
  while (current && !depths.has(current)) {
    trail.push(current);
    current = parents.get(current) ?? null;
  }
  let depth = current ? depths.get(current) : 0;
  while (trail.length) depths.set(trail.pop(), ++depth);
  return depths.get(entryId);
}
function nodeDepths(messages, parents = parentMap(messages)) {
  const depths = /* @__PURE__ */ new Map();
  for (const message of messages) resolveDepth(message.entryId, parents, depths);
  return depths;
}
function preferredSelection(messages, visible, leafId) {
  const parents = parentMap(messages);
  const visibleIds = new Set(visible.map((message) => message.entryId));
  let current = leafId;
  while (current) {
    if (visibleIds.has(current)) return current;
    current = parents.get(current) ?? null;
  }
  return visible.at(-1)?.entryId ?? null;
}
function childrenByParent(messages, parents) {
  const children = /* @__PURE__ */ new Map();
  for (const message of messages) {
    const parent = parents.get(message.entryId);
    if (!parent) continue;
    const siblings = children.get(parent) ?? [];
    siblings.push(message);
    children.set(parent, siblings);
  }
  for (const siblings of children.values()) {
    siblings.sort((left, right) => left.timestamp - right.timestamp || left.entryId.localeCompare(right.entryId));
  }
  return children;
}
function sortedRoots(messages, parents) {
  return messages.filter((message) => !parents.has(message.entryId)).sort((left, right) => Number(right.active) - Number(left.active) || left.timestamp - right.timestamp || left.entryId.localeCompare(right.entryId));
}
function placeRoot({ root, children, positions, initialLeafColumn }) {
  const stack = [{ message: root, depth: 0, expanded: false }];
  let leafColumn = initialLeafColumn;
  while (stack.length) {
    const frame = stack.pop();
    const descendants = children.get(frame.message.entryId) ?? [];
    if (!frame.expanded && descendants.length) {
      stack.push({ ...frame, expanded: true });
      for (let index = descendants.length - 1; index >= 0; index -= 1) {
        stack.push({ message: descendants[index], depth: frame.depth + 1, expanded: false });
      }
      continue;
    }
    const center = descendants.length ? descendants.reduce((sum, child) => sum + positions.get(child.entryId).x + NODE_WIDTH / 2, 0) / descendants.length : LAYOUT_PAD + NODE_WIDTH / 2 + leafColumn++ * (NODE_WIDTH + COLUMN_GAP);
    positions.set(frame.message.entryId, {
      x: center - NODE_WIDTH / 2,
      y: LAYOUT_PAD + frame.depth * (NODE_HEIGHT + ROW_GAP)
    });
  }
  return leafColumn;
}
function layoutTree(messages) {
  const positions = /* @__PURE__ */ new Map();
  const parents = parentMap(messages);
  if (!messages.length) return { positions, parentById: parents, width: 0, height: 0 };
  const children = childrenByParent(messages, parents);
  let leafColumn = 0;
  for (const root of sortedRoots(messages, parents)) {
    leafColumn = placeRoot({ root, children, positions, initialLeafColumn: leafColumn });
    leafColumn += 1;
  }
  let width = 0;
  let height = 0;
  for (const point of positions.values()) {
    width = Math.max(width, point.x + NODE_WIDTH + LAYOUT_PAD);
    height = Math.max(height, point.y + NODE_HEIGHT + LAYOUT_PAD);
  }
  return { positions, parentById: parents, width, height };
}
function clampScale(scale) {
  return Math.max(MIN_SCALE, Math.min(MAX_SCALE, scale));
}
function panView(view, deltaX, deltaY) {
  return { ...view, x: view.x - deltaX, y: view.y - deltaY };
}
function zoomView(view, scale, focus) {
  const nextScale = clampScale(scale);
  const worldX = (focus.x - view.x) / view.scale;
  const worldY = (focus.y - view.y) / view.scale;
  return { scale: nextScale, x: focus.x - worldX * nextScale, y: focus.y - worldY * nextScale };
}
function focusPath(viewport, activePoint, pathPoints) {
  const points = pathPoints.length ? pathPoints : [activePoint];
  let minX = activePoint.x;
  let maxX = activePoint.x + NODE_WIDTH;
  let minY = activePoint.y;
  for (const point of points) {
    minX = Math.min(minX, point.x);
    maxX = Math.max(maxX, point.x + NODE_WIDTH);
    minY = Math.min(minY, point.y);
  }
  const activeBottom = activePoint.y + NODE_HEIGHT;
  const availableWidth = Math.max(1, viewport.width - HORIZONTAL_SAFE_AREA * 2);
  const availableHeight = Math.max(1, viewport.height - TOP_SAFE_AREA - BOTTOM_SAFE_AREA);
  const scale = clampScale(Math.min(
    DEFAULT_SCALE,
    availableWidth / Math.max(NODE_WIDTH, maxX - minX),
    availableHeight / Math.max(NODE_HEIGHT, activeBottom - minY)
  ));
  return {
    scale,
    x: viewport.width / 2 - (minX + maxX) / 2 * scale,
    y: viewport.height - BOTTOM_SAFE_AREA - activeBottom * scale
  };
}
var FIT_MIN_SCALE = 0.6;
function fitTree(viewport, points) {
  if (!points.length) return null;
  let minX = points[0].x;
  let maxX = points[0].x + NODE_WIDTH;
  let minY = points[0].y;
  let maxY = points[0].y + NODE_HEIGHT;
  for (const point of points) {
    minX = Math.min(minX, point.x);
    maxX = Math.max(maxX, point.x + NODE_WIDTH);
    minY = Math.min(minY, point.y);
    maxY = Math.max(maxY, point.y + NODE_HEIGHT);
  }
  const availableWidth = Math.max(1, viewport.width - HORIZONTAL_SAFE_AREA * 2);
  const availableHeight = Math.max(1, viewport.height - TOP_SAFE_AREA - BOTTOM_SAFE_AREA);
  const scale = Math.min(DEFAULT_SCALE, availableWidth / (maxX - minX), availableHeight / (maxY - minY));
  if (scale < FIT_MIN_SCALE) return null;
  return {
    scale,
    x: viewport.width / 2 - (minX + maxX) / 2 * scale,
    y: TOP_SAFE_AREA + (availableHeight - (maxY - minY) * scale) / 2 - minY * scale
  };
}
function matchesQuery(message, query) {
  const normalized = query.trim().toLocaleLowerCase("zh-CN");
  if (!normalized) return true;
  return `${message.text} ${message.thought}`.toLocaleLowerCase("zh-CN").includes(normalized);
}

// src/context.js
var QUIESCENT_STATUSES = /* @__PURE__ */ new Set(["idle", "error"]);
function isRecord(value) {
  return Boolean(value) && typeof value === "object" && !Array.isArray(value);
}
function isHiddenContext(value) {
  return isRecord(value) && value.visible === false;
}
function inactiveContext(raw, error = null) {
  return {
    raw,
    workspace: null,
    session: null,
    tree: null,
    treeHash: null,
    sessionId: null,
    truncated: raw?.truncated === true,
    visible: false,
    error
  };
}
function parseMountContext(value) {
  if (isHiddenContext(value)) return inactiveContext(value);
  try {
    return parseContext(value);
  } catch (error) {
    const message = error instanceof Error ? error.message : String(error);
    return inactiveContext(value, `\u8BFB\u53D6\u5BBF\u4E3B\u4E0A\u4E0B\u6587\u5931\u8D25\uFF1A${message}`);
  }
}
function optionalRecord(value, field) {
  if (value === void 0 || value === null) return null;
  if (!isRecord(value)) throw new Error(`conversation_tree_invalid_${field}`);
  return value;
}
function optionalString(value, field) {
  if (value === void 0 || value === null) return null;
  if (typeof value !== "string" || !value) throw new Error(`conversation_tree_invalid_${field}`);
  return value;
}
function optionalBoolean(value, field, fallback) {
  if (value === void 0 || value === null) return fallback;
  if (typeof value !== "boolean") throw new Error(`conversation_tree_invalid_${field}`);
  return value;
}
function referenceString(reference, field) {
  const value = optionalString(reference[field], `reference_${field}`);
  if (!value) throw new Error(`conversation_tree_invalid_reference_${field}`);
  return value;
}
function parseProjection(session) {
  const projection = optionalRecord(session?.conversation_tree, "projection");
  if (!projection) return { tree: null, treeHash: null };
  const tree = validateTree(projection);
  const treeHash = optionalString(projection.treeHash, "tree_hash");
  return { tree, treeHash };
}
function resolveSessionId(session, tree) {
  const sessionId = optionalString(session?.session_id, "session_id");
  if (sessionId) return sessionId;
  return tree?.sessionId ?? null;
}
function parseContext(value) {
  if (value !== null && value !== void 0 && !isRecord(value)) {
    throw new Error("conversation_tree_invalid_context");
  }
  const context = value ?? {};
  const truncated = optionalBoolean(context.truncated, "truncated", false);
  const visible = optionalBoolean(context.visible, "visible", true);
  const workspace = optionalRecord(context.workspace, "workspace");
  const session = optionalRecord(workspace?.session, "session");
  const { tree, treeHash } = parseProjection(session);
  const sessionId = resolveSessionId(session, tree);
  if (tree?.sessionId && sessionId && tree.sessionId !== sessionId) {
    throw new Error("conversation_tree_session_mismatch");
  }
  return {
    raw: context,
    workspace,
    session,
    tree,
    treeHash,
    sessionId,
    truncated,
    visible
  };
}
function sourceState(context, hasLoadedTree = false) {
  if (context.tree) return { availability: "cached", label: "\u7F13\u5B58" };
  if (hasLoadedTree) return { availability: "ready", label: "\u5DF2\u8BFB\u53D6" };
  if (!context.sessionId) return { availability: "missing_session", label: "\u65E0\u4F1A\u8BDD" };
  if (!supportsTreeSnapshot(context)) {
    return { availability: "unsupported", label: "\u4E0D\u53EF\u7528" };
  }
  return { availability: "requires_restore", label: "\u5F85\u52A0\u8F7D" };
}
function supportsTreeSnapshot(context) {
  return context.session?.tree_capability?.snapshot !== false;
}
function canReadTree(context) {
  return Boolean(context.sessionId) && supportsTreeSnapshot(context);
}
function navigationBlock(context, tree, treeHash) {
  if (!context.visible) return "\u5BF9\u8BDD\u6811\u5F53\u524D\u4E0D\u53EF\u89C1";
  if (context.truncated) return "\u5BBF\u4E3B\u4E0A\u4E0B\u6587\u5DF2\u622A\u65AD\uFF0C\u4EC5\u53EF\u6D4F\u89C8";
  if (!treeHash) return "\u7F3A\u5C11\u5BBF\u4E3B\u53D1\u5E03\u7684\u6743\u5A01\u6811\u6458\u8981\uFF0C\u4EC5\u53EF\u6D4F\u89C8";
  const sessionBlock = sessionNavigationBlock(context.session);
  if (sessionBlock) return sessionBlock;
  const leaf = activeLeafId(tree.messages, tree.activeLeafId);
  return leaf ? null : "\u5BF9\u8BDD\u6811\u6CA1\u6709\u6D3B\u52A8\u5206\u652F";
}
function sessionNavigationBlock(session) {
  if (!session) return "\u5BBF\u4E3B\u4E0A\u4E0B\u6587\u4E0D\u5305\u542B\u5F53\u524D\u4F1A\u8BDD\u72B6\u6001";
  if (session.tree_capability?.navigate !== true) return "\u5F53\u524D Provider \u4E0D\u652F\u6301\u5206\u652F\u5207\u6362";
  if (!QUIESCENT_STATUSES.has(session.status)) return "\u4F1A\u8BDD\u8FD0\u884C\u4E2D\uFF0C\u6682\u4E0D\u80FD\u5207\u6362\u5206\u652F";
  if (session.consistency !== "synchronized") return "\u4F1A\u8BDD\u72B6\u6001\u5C1A\u672A\u540C\u6B65";
  const pending = session.pending_interactions;
  if (pending !== void 0 && pending !== null && !isRecord(pending)) return "\u4F1A\u8BDD\u5F85\u5904\u7406\u4EA4\u4E92\u72B6\u6001\u65E0\u6548";
  if (pending && Object.keys(pending).length) return "\u4F1A\u8BDD\u5B58\u5728\u5F85\u5904\u7406\u4EA4\u4E92";
  return null;
}
function messageForEntry(session, entryId) {
  const messages = Array.isArray(session?.messages) ? session.messages : [];
  return messages.find((message) => message?.entry_id === entryId || message?.turn_key === entryId) ?? null;
}
function lineReferenceLabel(reference) {
  if (!Number.isInteger(reference.line) || reference.line < 1) {
    throw new Error("conversation_tree_invalid_reference_line");
  }
  return `${referenceString(reference, "name")}:${reference.line}`;
}
var REFERENCE_LABELS = {
  path: (reference) => referenceString(reference, "name"),
  "line-comment": lineReferenceLabel,
  finding: (reference) => referenceString(reference, "title"),
  "project-outcome": (reference) => referenceString(reference, "title"),
  "project-outcomes": (reference) => `${referenceString(reference, "projectName")}/\u6210\u679C`,
  "traffic-flow": (reference) => `${referenceString(reference, "method")} ${referenceString(reference, "host")}`,
  "project-findings": (reference) => `${referenceString(reference, "projectName")}/\u6F0F\u6D1E`,
  project: (reference) => referenceString(reference, "projectName")
};
function referenceLabel(reference) {
  if (!isRecord(reference)) throw new Error("conversation_tree_invalid_reference");
  const format = REFERENCE_LABELS[reference.kind];
  if (!format) throw new Error(`conversation_tree_unknown_reference: ${String(reference.kind)}`);
  return format(reference);
}
function referencesFromMessage(message) {
  if (!message?.content) return [];
  if (!isRecord(message.content) || !Array.isArray(message.content.parts)) {
    throw new Error("conversation_tree_invalid_composer_document");
  }
  return message.content.parts.flatMap((part) => {
    if (!isRecord(part)) throw new Error("conversation_tree_invalid_composer_part");
    return part.kind === "reference" ? [referenceLabel(part.reference)] : [];
  });
}
function inspectorContext(session, selectedPath) {
  const selectedUser = [...selectedPath].reverse().find((message2) => message2.role === "user");
  const entryId = selectedUser?.entryId ?? null;
  const checkpoint = optionalEntryRecord(session?.conversation_contexts, entryId, "checkpoint");
  const message = optionalEntryMessage(session, entryId);
  const characters = selectedPath.reduce((total, item) => total + item.text.length + item.thought.length, 0);
  const commands = commandNames(checkpoint);
  return {
    model: recordedValue(checkpoint?.model, session?.model),
    mode: recordedValue(checkpoint?.mode, session?.mode),
    thinking: recordedValue(checkpoint?.thinking, session?.thinking),
    characters,
    tokens: recordedValue(checkpoint?.usage?.total_tokens, session?.usage?.total_tokens),
    commands,
    references: referencesFromMessage(message)
  };
}
function inspectorContextResult(session, selectedPath) {
  try {
    return { status: "ready", value: inspectorContext(session, selectedPath) };
  } catch (error) {
    return { status: "error", message: error instanceof Error ? error.message : String(error) };
  }
}
function optionalEntryRecord(records, entryId, field) {
  if (!entryId) return null;
  return optionalRecord(records?.[entryId], field);
}
function optionalEntryMessage(session, entryId) {
  if (!entryId) return null;
  return messageForEntry(session, entryId);
}
function commandNames(checkpoint) {
  const commands = checkpoint?.command_names ?? [];
  if (!Array.isArray(commands) || commands.some((command) => typeof command !== "string")) {
    throw new Error("conversation_tree_invalid_command_names");
  }
  return commands;
}
function recordedValue(primary, secondary) {
  return primary ?? secondary ?? null;
}

// src/model.js
function graphModel(state) {
  if (!state.tree) return null;
  const messages = state.tree.messages;
  const leafId = activeLeafId(messages, state.tree.activeLeafId);
  const active = activePath(messages, leafId);
  const activeIds = new Set(active.map((message) => message.entryId));
  const scoped = state.mode === "active" ? messages.filter((message) => activeIds.has(message.entryId)) : messages;
  const visible = visibleMessages(scoped, state.showAgentMessages);
  const visibleIds = new Set(visible.map((message) => message.entryId));
  const selectedId = state.selectedId && visibleIds.has(state.selectedId) ? state.selectedId : preferredSelection(messages, visible, leafId);
  const layout = layoutTree(visible);
  const depths = nodeDepths(visible, layout.parentById);
  const positioned = visible.flatMap((message) => {
    const point = layout.positions.get(message.entryId);
    return point ? [{ message, ...point }] : [];
  });
  const positions = new Map(positioned.map((item) => [item.message.entryId, item]));
  return { messages, leafId, active, activeIds, visible, selectedId, layout, depths, positioned, positions };
}
function isNewerMessage(candidate, current) {
  if (!current) return true;
  return candidate.timestamp > current.timestamp || candidate.timestamp === current.timestamp && candidate.entryId.localeCompare(current.entryId) > 0;
}
function navigationTarget(messages, selected, activeIds) {
  if (selected.role === "assistant") {
    return { targetEntryId: selected.entryId, current: false, block: null };
  }
  if (activeIds.has(selected.entryId)) return { targetEntryId: null, current: true, block: null };
  const parents = parentMap(messages);
  const children = /* @__PURE__ */ new Map();
  for (const message of messages) {
    const parent = parents.get(message.entryId);
    if (!parent) continue;
    let siblings = children.get(parent);
    if (!siblings) {
      siblings = [];
      children.set(parent, siblings);
    }
    siblings.push(message);
  }
  let target = null;
  const stack = [selected];
  while (stack.length) {
    const current = stack.pop();
    if (current.role === "assistant" && isNewerMessage(current, target)) target = current;
    const next = children.get(current.entryId);
    if (next) {
      for (const child of next) stack.push(child);
    }
  }
  if (!target) return { targetEntryId: null, current: false, block: "\u8BE5\u7528\u6237\u6D88\u606F\u8FD8\u6CA1\u6709 Agent \u56DE\u590D\uFF0C\u65E0\u6CD5\u5207\u6362\u5230\u6B64\u5206\u652F" };
  return { targetEntryId: target.entryId, current: false, block: null };
}
function selectedModel(state, graph) {
  if (!graph?.selectedId) return null;
  const selected = graph.messages.find((message) => message.entryId === graph.selectedId);
  if (!selected) throw new Error(`conversation_tree_selection_missing: ${graph.selectedId}`);
  const path = treePath(graph.messages, selected.entryId);
  return {
    selected,
    path,
    target: navigationTarget(graph.messages, selected, graph.activeIds),
    inspector: inspectorContextResult(state.context.session, path),
    navigationBlock: navigationBlock(state.context, state.tree, state.treeHash)
  };
}
function orderedNodeIds(graph) {
  return [...graph.positioned].sort((left, right) => left.y - right.y || left.x - right.x || left.message.entryId.localeCompare(right.message.entryId)).map((item) => item.message.entryId);
}
function queryMatches(graph, query) {
  return new Map(graph.visible.map((message) => [message.entryId, matchesQuery(message, query)]));
}

// src/controller-state.js
var READ_STATUS_LABELS = {
  verification_pending: "\u6838\u9A8C\u4E2D",
  conflict_deferred: "\u6709\u51B2\u7A81",
  busy: "\u8FD0\u884C\u4E2D",
  runtime_unavailable: "\u5F85\u52A0\u8F7D",
  unverifiable: "\u4E0D\u53EF\u6838\u9A8C",
  streamed: "\u6B63\u5728\u63A5\u6536"
};
function errorMessage(value) {
  return value instanceof Error ? value.message : String(value);
}
function initialControllerState(context, source) {
  return {
    context,
    tree: context.tree,
    treeHash: context.treeHash,
    source,
    error: context.error ?? null,
    notice: null,
    loading: false,
    navigating: false,
    loadedTree: false,
    navigationBaseHash: null,
    selectedId: null,
    mode: "all",
    showAgentMessages: false,
    query: "",
    contextExpanded: true,
    view: { x: 24, y: 24, scale: DEFAULT_SCALE },
    drag: null,
    generation: 0
  };
}
function canStartRead({ disposed, loading, navigating, readSupported, visible }) {
  return !disposed && !loading && !navigating && readSupported && visible;
}
function canStartNavigation({ disposed, loading, navigating, visible }) {
  return !disposed && !loading && !navigating && visible;
}
function treeViewRevision(tree) {
  if (!tree) return null;
  const nodes = tree.messages.map((message) => [
    message.entryId,
    message.parentId,
    message.branchGroupId,
    message.role,
    message.timestamp,
    message.active
  ]);
  return JSON.stringify([tree.sessionId, tree.activeLeafId, nodes]);
}
function requestAuthorityRevision(context) {
  const session = context.session;
  const leafId = context.tree ? activeLeafId(context.tree.messages, context.tree.activeLeafId) : null;
  return stableSerialize([
    context.sessionId,
    context.treeHash,
    context.visible,
    context.truncated,
    leafId,
    Boolean(session),
    session?.status,
    session?.consistency,
    session?.pending_interactions,
    session?.tree_capability?.snapshot,
    session?.tree_capability?.navigate
  ]);
}
function stableSerialize(value) {
  if (value === null || typeof value !== "object") return JSON.stringify(value) ?? "null";
  if (Array.isArray(value)) return `[${value.map(stableSerialize).join(",")}]`;
  return `{${Object.entries(value).sort(([left], [right]) => left.localeCompare(right)).map(([key, item]) => `${JSON.stringify(key)}:${stableSerialize(item)}`).join(",")}}`;
}
function contextRevision(value) {
  const source = value && typeof value === "object" && "raw" in value ? value.raw : value;
  return stableSerialize(source);
}
function isRequestCurrent({ disposed, state, fence }) {
  return !disposed && fence.generation === state.generation && fence.sessionId === state.context.sessionId;
}
function contextFailurePatch({ context, raw, message }) {
  return {
    context: { ...context, raw, visible: false },
    treeHash: null,
    error: `\u8BFB\u53D6\u5BBF\u4E3B\u4E0A\u4E0B\u6587\u5931\u8D25\uFF1A${message}`,
    loading: false,
    navigating: false,
    drag: null
  };
}
function readResponsePatch(response, expectedSessionId, navigationBaseHash = null) {
  if (!response || typeof response !== "object" || typeof response.status !== "string") {
    throw new Error("conversation_tree_invalid_read_response");
  }
  if (response.status === "ready") {
    return {
      tree: validateResponseTree(response.tree, expectedSessionId),
      treeHash: null,
      loadedTree: true,
      navigationBaseHash,
      source: { availability: "ready", label: "\u5DF2\u8BFB\u53D6" },
      selectedId: null
    };
  }
  const label = READ_STATUS_LABELS[response.status];
  if (!label) throw new Error(`conversation_tree_unknown_read_status: ${response.status}`);
  return {
    treeHash: null,
    source: { availability: response.status, label },
    notice: `\u5BF9\u8BDD\u6811\u6682\u4E0D\u53EF\u8BFB\uFF1A${label}`
  };
}
function validateResponseTree(value, expectedSessionId) {
  const tree = validateTree(value);
  if (!expectedSessionId || tree.sessionId !== expectedSessionId) {
    throw new Error("conversation_tree_response_session_mismatch");
  }
  return tree;
}
function validateNavigationTree(value, expectedSessionId, targetEntryId) {
  const tree = validateResponseTree(value, expectedSessionId);
  if (activeLeafId(tree.messages, tree.activeLeafId) !== targetEntryId) {
    throw new Error("conversation_tree_navigation_target_mismatch");
  }
  return tree;
}

// src/elements.js
function element(tag2, className, text) {
  const node = document.createElement(tag2);
  if (className) node.className = className;
  if (text !== void 0) node.textContent = text;
  return node;
}
function button(className, text, label) {
  const node = element("button", className, text);
  node.type = "button";
  if (label) node.setAttribute("aria-label", label);
  return node;
}
function svgElement(tag2, attributes = {}) {
  const node = document.createElementNS("http://www.w3.org/2000/svg", tag2);
  for (const [name, value] of Object.entries(attributes)) node.setAttribute(name, String(value));
  return node;
}
function shortText(value, length = 52) {
  const normalized = String(value ?? "").replace(/\s+/g, " ").trim();
  if (!normalized) return "\uFF08\u7A7A\u6D88\u606F\uFF09";
  return normalized.length <= length ? normalized : `${normalized.slice(0, length)}\u2026`;
}
function formatTime(value, full = false) {
  if (!Number.isFinite(value)) throw new Error("conversation_tree_invalid_timestamp");
  const options = full ? { year: "numeric", month: "2-digit", day: "2-digit", hour: "2-digit", minute: "2-digit", second: "2-digit", hour12: false } : { hour: "2-digit", minute: "2-digit", hour12: false };
  return new Date(value).toLocaleString("zh-CN", options);
}
function displayValue(value) {
  if (value === null || value === void 0 || value === "") return "\u672A\u8BB0\u5F55";
  if (typeof value === "string") return value;
  return JSON.stringify(value);
}
function factList(className, fields) {
  const list = element("dl", className);
  for (const [label, value, title] of fields) {
    const description = element("dd", "", String(value));
    if (title) description.title = title;
    list.append(element("dt", "", label), description);
  }
  return list;
}

// src/icons.js
var ICON_PATHS = {
  branch: ["M7 4v9", "M17 4v3a5 5 0 0 1-5 5H9", "M9.5 18a2.5 2.5 0 1 1-5 0 2.5 2.5 0 0 1 5 0Z", "M7 13v2.5"],
  chevronRight: ["M9 6l6 6-6 6"],
  info: ["M21 12a9 9 0 1 1-18 0 9 9 0 0 1 18 0Z", "M12 11v5", "M12 7.5v.01"],
  minus: ["M5 12h14"],
  plus: ["M12 5v14", "M5 12h14"],
  refresh: ["M20 11a8 8 0 0 0-14.3-4.3L4 8.5", "M4 4v4.5h4.5", "M4 13a8 8 0 0 0 14.3 4.3l1.7-1.8", "M20 20v-4.5h-4.5"],
  search: ["M17 11a6 6 0 1 1-12 0 6 6 0 0 1 12 0Z", "M20 20l-4.5-4.5"],
  tree: ["M9 5.5a2.5 2.5 0 1 1 5 0 2.5 2.5 0 0 1-5 0Z", "M3.5 18.5a2.5 2.5 0 1 1 5 0 2.5 2.5 0 0 1-5 0Z", "M15.5 18.5a2.5 2.5 0 1 1 5 0 2.5 2.5 0 0 1-5 0Z", "M11.5 8v3", "M6 16v-2a3 3 0 0 1 3-3h5a3 3 0 0 1 3 3v2"]
};
function icon(name, size = 16) {
  const svg = svgElement("svg", {
    "aria-hidden": "true",
    fill: "none",
    width: size,
    height: size,
    viewBox: "0 0 24 24",
    stroke: "currentColor",
    "stroke-width": 1.75,
    "stroke-linecap": "round",
    "stroke-linejoin": "round"
  });
  for (const d of ICON_PATHS[name] ?? []) svg.append(svgElement("path", { d }));
  return svg;
}

// src/view.js
var MIN_STAGE_WIDTH = 520;
var MIN_STAGE_HEIGHT = 360;
var CURVE_MINIMUM = 20;
function setHidden(node, hidden) {
  node.hidden = hidden;
}
function renderNotice(controls, state) {
  let message = state.error;
  let error = Boolean(message);
  if (!message && state.notice) message = state.notice;
  if (!message && state.context.truncated) message = "\u5BBF\u4E3B\u4E0A\u4E0B\u6587\u5DF2\u622A\u65AD\uFF1B\u53EF\u6D4F\u89C8\u5DF2\u8BFB\u53D6\u5185\u5BB9\uFF0C\u5206\u652F\u5207\u6362\u4FDD\u6301\u7981\u7528\u3002";
  if (!message && state.tree && !state.treeHash) message = "\u7F3A\u5C11\u5BBF\u4E3B\u53D1\u5E03\u7684\u6743\u5A01\u6811\u6458\u8981\uFF1B\u5F53\u524D\u4EC5\u53EF\u6D4F\u89C8\u3002";
  controls.notice.textContent = message ?? "";
  controls.notice.className = `ct-notice${error ? " is-error" : ""}`;
  setHidden(controls.notice, !message);
}
function renderHeader(controls, state) {
  controls.badge.textContent = state.source.label;
  controls.badge.className = `ct-badge is-${state.source.availability}`;
  controls.refresh.disabled = state.loading || state.navigating || !canReadTree(state.context) || !state.context.visible;
  controls.refresh.setAttribute("aria-busy", String(state.loading));
  controls.search.value = state.query;
  controls.all.setAttribute("aria-pressed", String(state.mode === "all"));
  controls.active.setAttribute("aria-pressed", String(state.mode === "active"));
  controls.checkbox.checked = state.showAgentMessages;
  renderNotice(controls, state);
}
function emptyContent(state, graph) {
  if (state.loading) return ["\u6B63\u5728\u8BFB\u53D6\u5BF9\u8BDD\u6811", "\u6B63\u5728\u4ECE\u5F53\u524D\u4F1A\u8BDD\u8BFB\u53D6\u771F\u5B9E Provider \u6D88\u606F\u6811\u3002", false];
  if (state.source.availability === "unsupported") {
    return ["\u5F53\u524D Provider \u4E0D\u652F\u6301\u5BF9\u8BDD\u6811", state.context.session?.tree_capability?.reason ?? "\u5BBF\u4E3B\u660E\u786E\u62A5\u544A\u8BE5\u4F1A\u8BDD\u4E0D\u652F\u6301\u6D88\u606F\u6811\u5FEB\u7167\u3002", false];
  }
  if (state.source.availability === "missing_session") return ["\u5F53\u524D\u672A\u7ED1\u5B9A\u4F1A\u8BDD", "\u6253\u5F00\u6216\u9009\u62E9\u4E00\u4E2A\u4F1A\u8BDD\u540E\u53EF\u8BFB\u53D6\u5BF9\u8BDD\u6811\u3002", false];
  if (graph && !graph.messages.length) return ["\u5F53\u524D\u5BF9\u8BDD\u6811\u6CA1\u6709\u6D88\u606F\u8282\u70B9", "\u5BBF\u4E3B\u8FD4\u56DE\u4E86\u4E00\u4E2A\u6709\u6548\u7684\u7A7A\u5BF9\u8BDD\u6811\u5FEB\u7167\u3002", false];
  if (graph && !graph.visible.length) return ["\u5F53\u524D\u8303\u56F4\u6CA1\u6709\u53EF\u89C1\u8282\u70B9", "\u53EF\u8C03\u6574\u8303\u56F4\u6216\u5F00\u542F\u201C\u663E\u793A Agent \u8282\u70B9\u201D\u67E5\u770B\u5176\u4ED6\u8282\u70B9\u3002", false];
  return ["\u5C1A\u672A\u7F13\u5B58\u5BF9\u8BDD\u6811", "\u52A0\u8F7D\u5B8C\u6574\u6811\u662F\u663E\u5F0F\u64CD\u4F5C\uFF0C\u53EF\u80FD\u6062\u590D\u5F53\u524D\u4F1A\u8BDD\u7684\u672C\u5730\u8FD0\u884C\u65F6\u3002", true];
}
function renderEmpty(controls, state, graph) {
  const [title, detail, canLoad] = emptyContent(state, graph);
  controls.emptyTitle.textContent = title;
  controls.emptyDetail.textContent = detail;
  setHidden(controls.load, !canLoad);
  controls.load.disabled = state.loading || state.navigating || !canReadTree(state.context) || !state.context.visible;
  setHidden(controls.empty, Boolean(graph?.visible.length));
}
function linkPath(item, parent) {
  const startX = parent.x + NODE_WIDTH / 2;
  const startY = parent.y + NODE_HEIGHT;
  const endX = item.x + NODE_WIDTH / 2;
  const endY = item.y;
  const middle = startY + Math.max(CURVE_MINIMUM, (endY - startY) / 2);
  return `M ${startX} ${startY} C ${startX} ${middle}, ${endX} ${middle}, ${endX} ${endY}`;
}
function renderLinks(graph, width, height) {
  const svg = svgElement("svg", { class: "ct-links", width, height, "aria-hidden": "true" });
  for (const item of graph.positioned) {
    const parentId = graph.layout.parentById.get(item.message.entryId);
    const parent = parentId ? graph.positions.get(parentId) : null;
    if (!parent) continue;
    const path = svgElement("path", { d: linkPath(item, parent) });
    if (graph.activeIds.has(item.message.entryId) && graph.activeIds.has(parentId)) path.classList.add("is-active");
    svg.append(path);
  }
  return svg;
}
function nodeClass(item, graph, state) {
  const classes = ["ct-node", `role-${item.message.role}`];
  if (graph.activeIds.has(item.message.entryId)) classes.push("is-active");
  if (graph.selectedId === item.message.entryId) classes.push("is-selected");
  if (!matchesQuery(item.message, state.query)) classes.push("is-dimmed");
  return classes.join(" ");
}
function renderNode({ item, graph, state, actions }) {
  const node = button(nodeClass(item, graph, state));
  node.disabled = !state.context.visible;
  node.dataset.entryId = item.message.entryId;
  node.setAttribute("role", "treeitem");
  node.setAttribute("aria-selected", String(graph.selectedId === item.message.entryId));
  node.setAttribute("aria-level", String(graph.depths.get(item.message.entryId)));
  if (item.message.entryId === graph.leafId) node.setAttribute("aria-current", "true");
  node.tabIndex = graph.selectedId === item.message.entryId ? 0 : -1;
  node.style.transform = `translate(${item.x}px, ${item.y}px)`;
  node.title = item.message.text || item.message.thought || "\u7A7A\u6D88\u606F";
  const meta = element("span", "ct-node-meta");
  meta.append(document.createTextNode(item.message.role === "user" ? "\u7528\u6237" : "Agent"));
  if (item.message.entryId === graph.leafId) meta.append(element("i", "", "\u5F53\u524D"));
  node.append(meta, element("strong", "", shortText(item.message.text || item.message.thought)), element("small", "", formatTime(item.message.timestamp)));
  node.addEventListener("click", () => actions.select(item.message.entryId));
  node.addEventListener("keydown", (event) => actions.key(event, item.message.entryId));
  return node;
}
function applyTransform(controls, state) {
  controls.stage.style.transform = `translate(${state.view.x}px, ${state.view.y}px) scale(${state.view.scale})`;
  controls.reset.textContent = `${Math.round(state.view.scale * 100)}%`;
  controls.minus.disabled = state.view.scale <= MIN_SCALE || !state.context.visible;
  controls.plus.disabled = state.view.scale >= MAX_SCALE || !state.context.visible;
}
function renderGraph({ controls, state, graph, actions }) {
  controls.stage.replaceChildren();
  if (!graph?.visible.length) {
    setHidden(controls.canvas, true);
    return;
  }
  setHidden(controls.canvas, false);
  const width = Math.max(graph.layout.width, MIN_STAGE_WIDTH);
  const height = Math.max(graph.layout.height, MIN_STAGE_HEIGHT);
  controls.stage.style.width = `${width}px`;
  controls.stage.style.height = `${height}px`;
  controls.stage.append(renderLinks(graph, width, height));
  for (const item of graph.positioned) controls.stage.append(renderNode({ item, graph, state, actions }));
  applyTransform(controls, state);
}
function tag(text, current = false) {
  return element("span", `ct-tag${current ? " is-current" : ""}`, text);
}
function pills(label, values) {
  const row = element("div", "ct-pills");
  row.append(element("strong", "", label));
  for (const value of values) row.append(tag(value));
  return row;
}
function renderKnownContext(container, value) {
  container.append(factList("", [
    ["\u6A21\u578B", displayValue(value.model)],
    ["\u6A21\u5F0F", displayValue(value.mode)],
    ["Thinking", displayValue(value.thinking)],
    ["\u5DF2\u77E5\u5B57\u7B26", value.characters.toLocaleString("zh-CN")],
    ["Token", value.tokens ?? "\u672A\u63D0\u4F9B"]
  ]));
  if (value.references.length) container.append(pills("\u5F15\u7528", value.references));
  if (value.commands.length) container.append(element("div", "ct-context-note", `\u53EF\u7528\u547D\u4EE4\uFF1A${value.commands.join("\u3001")}`));
  container.append(element("div", "ct-context-note", "\u8FD9\u91CC\u53EA\u5C55\u793A xSec \u5DF2\u8BB0\u5F55\u7684\u6D88\u606F\u3001\u914D\u7F6E\u4E0E\u5F15\u7528\uFF1BProvider \u5185\u90E8\u9690\u85CF\u4E0A\u4E0B\u6587\u53EF\u80FD\u4E0D\u5728\u5176\u4E2D\u3002"));
}
function renderInspectorContext(container, inspector) {
  if (inspector.status === "error") {
    container.append(element("div", "ct-notice is-error", `\u8BFB\u53D6\u8282\u70B9\u4E0A\u4E0B\u6587\u5931\u8D25\uFF1A${inspector.message}`));
    return;
  }
  renderKnownContext(container, inspector.value);
}
function navigationButton({ state, graph, selected, actions }) {
  const isCurrent = selected.target.current || selected.selected.entryId === graph.leafId;
  const label = isCurrent ? "\u5F53\u524D\u5206\u652F" : "\u5207\u6362\u5230\u6B64\u5206\u652F";
  const action = button(`ui-button ct-action${isCurrent ? "" : " is-primary"}`, state.navigating ? "\u6B63\u5728\u5207\u6362\u2026" : label);
  if (!isCurrent) action.prepend(icon("branch", 14));
  const blocked = selected.navigationBlock ?? selected.target.block;
  action.disabled = isCurrent || Boolean(blocked) || state.loading || state.navigating;
  const userNode = selected.selected.role === "user";
  action.title = isCurrent ? "\u8BE5\u8282\u70B9\u5DF2\u662F\u5F53\u524D\u5206\u652F" : blocked ?? (userNode ? "\u5207\u6362\u5230\u8BE5\u5206\u652F\u6700\u65B0\u7684 Agent \u56DE\u590D" : "\u7CBE\u786E\u5207\u6362\u5230\u6240\u9009\u5206\u652F");
  action.addEventListener("click", () => actions.navigate(selected.selected.entryId));
  return action;
}
function renderInspector({ controls, state, graph, selected, actions }) {
  controls.inspector.replaceChildren();
  setHidden(controls.inspector, !selected);
  if (!selected) return;
  const header = element("header");
  const tags = element("span", "ct-tags");
  tags.append(tag(selected.selected.role === "user" ? "\u7528\u6237" : "Agent"));
  if (selected.selected.entryId === graph.leafId) tags.append(tag("\u5F53\u524D\u5206\u652F", true));
  header.append(tags, navigationButton({ state, graph, selected, actions }));
  const preview = element("p", "ct-preview", selected.selected.text || selected.selected.thought || "\uFF08\u7A7A\u6D88\u606F\uFF09");
  const facts = factList("ct-facts", [
    ["\u8DEF\u5F84", `${selected.path.length} \u4E2A\u6D88\u606F\u8282\u70B9`],
    ["\u65F6\u95F4", formatTime(selected.selected.timestamp, true)],
    ["\u8282\u70B9", selected.selected.entryId.slice(0, 12), selected.selected.entryId]
  ]);
  const toggle = button("ct-context-toggle", "\u5DF2\u77E5\u4E0A\u4E0B\u6587");
  toggle.prepend(icon("chevronRight", 14));
  toggle.disabled = !state.context.visible;
  toggle.setAttribute("aria-expanded", String(state.contextExpanded));
  toggle.addEventListener("click", actions.context);
  const context = element("div", "ct-context");
  setHidden(context, !state.contextExpanded);
  renderInspectorContext(context, selected.inspector);
  controls.inspector.append(header, preview, facts, toggle, context);
}
function summaryText(state, graph) {
  const count = (messages, role) => messages.filter((message) => message.role === role).length;
  const users = count(graph.visible, "user");
  const agents = count(graph.visible, "assistant");
  const shown = agents ? `\u7528\u6237 ${users} \xB7 Agent ${agents}` : `\u7528\u6237 ${users}`;
  const scope = state.mode === "active" ? "\u5F53\u524D\u8DEF\u5F84" : "\u5168\u90E8";
  const total = `\u5168\u6811\u5171 ${graph.messages.length} \u4E2A\u8282\u70B9\uFF08\u7528\u6237 ${count(graph.messages, "user")} \xB7 Agent ${count(graph.messages, "assistant")}\uFF09`;
  return `${scope}\u663E\u793A ${graph.visible.length} \u4E2A\u8282\u70B9\uFF08${shown}\uFF09\xB7 ${total}`;
}
function renderView({ controls, state, graph, selected, actions }) {
  controls.shell.inert = !state.context.visible;
  renderHeader(controls, state);
  renderEmpty(controls, state, graph);
  controls.summary.textContent = graph ? summaryText(state, graph) : "";
  setHidden(controls.summary, !graph);
  controls.search.disabled = !graph || !state.context.visible;
  controls.all.disabled = !graph || !state.context.visible;
  controls.active.disabled = !graph || !state.context.visible;
  controls.checkbox.disabled = !graph || !state.context.visible;
  renderGraph({ controls, state, graph, actions });
  renderInspector({ controls, state, graph, selected, actions });
}
function renderFatal(controls, message) {
  controls.notice.textContent = message;
  controls.notice.className = "ct-notice is-error";
  setHidden(controls.notice, false);
  setHidden(controls.canvas, true);
  setHidden(controls.inspector, true);
  setHidden(controls.empty, true);
}

// src/interactions.js
var WHEEL_LINE_PIXELS = 16;
var ZOOM_STEP = 0.08;
var ConversationTreeInteractions = class {
  constructor(runtime) {
    this.runtime = runtime;
  }
  actions() {
    return {
      query: (value) => this.query(value),
      mode: (value) => this.mode(value),
      agents: (value) => this.agents(value),
      select: (entryId) => this.select(entryId),
      key: (event, entryId) => this.key(event, entryId),
      context: () => this.toggleContext(),
      zoom: (delta) => this.zoom(delta),
      reset: () => this.resetView(),
      pointerDown: (event) => this.pointerDown(event),
      pointerMove: (event) => this.pointerMove(event),
      pointerUp: (event) => this.pointerUp(event),
      wheel: (event) => this.wheel(event)
    };
  }
  query(value) {
    this.runtime.state.query = value;
    this.runtime.render();
  }
  mode(value) {
    const state = this.runtime.state;
    state.mode = value;
    if (value === "active") state.selectedId = graphModel(state)?.leafId;
    this.runtime.render();
    this.resetView();
  }
  agents(value) {
    this.runtime.state.showAgentMessages = value;
    this.runtime.render();
    this.resetView();
  }
  toggleContext() {
    this.runtime.state.contextExpanded = !this.runtime.state.contextExpanded;
    this.runtime.render();
  }
  resetView() {
    const { state, controls } = this.runtime;
    const graph = graphModel(state);
    if (!graph?.positioned.length || !controls) return;
    const anchor = graph.positions.get(graph.leafId) ?? graph.positions.get(graph.selectedId) ?? graph.positioned[0];
    const points = graph.active.flatMap((message) => {
      const point = graph.positions.get(message.entryId);
      return point ? [{ x: point.x, y: point.y }] : [];
    });
    const rect = controls.canvas.getBoundingClientRect();
    const viewport = { width: rect.width, height: rect.height };
    state.view = fitTree(viewport, graph.positioned) ?? focusPath(viewport, anchor, points);
    applyTransform(controls, state);
  }
  zoom(delta, origin) {
    const { state, controls } = this.runtime;
    if (!controls || !state.tree || !state.context.visible) return;
    const rect = controls.canvas.getBoundingClientRect();
    const focus = origin ?? { x: rect.width / 2, y: rect.height / 2 };
    state.view = zoomView(state.view, state.view.scale + delta, focus);
    applyTransform(controls, state);
  }
  select(entryId, focus = false) {
    const { state, controls } = this.runtime;
    state.selectedId = entryId;
    this.runtime.render();
    if (focus) controls?.stage.querySelector(`[data-entry-id="${CSS.escape(entryId)}"]`)?.focus();
  }
  key(event, entryId) {
    const graph = graphModel(this.runtime.state);
    if (!graph) return;
    const ids = orderedNodeIds(graph);
    const index = ids.indexOf(entryId);
    const offsets = { ArrowLeft: -1, ArrowUp: -1, ArrowRight: 1, ArrowDown: 1 };
    let next = offsets[event.key] === void 0 ? null : ids[index + offsets[event.key]];
    if (event.key === "Home") next = ids[0];
    if (event.key === "End") next = ids.at(-1);
    if (!next) return;
    event.preventDefault();
    this.select(next, true);
  }
  pointerDown(event) {
    const { state, controls } = this.runtime;
    if (event.button !== 0 || !state.context.visible) return;
    if (event.target.closest(".ct-node,[data-tree-control],button,input")) return;
    event.currentTarget.setPointerCapture(event.pointerId);
    state.drag = { pointerId: event.pointerId, x: event.clientX, y: event.clientY, view: state.view };
    controls.canvas.classList.add("is-dragging");
  }
  pointerMove(event) {
    const { state, controls } = this.runtime;
    const drag = state.drag;
    if (!drag || drag.pointerId !== event.pointerId) return;
    state.view = { ...drag.view, x: drag.view.x + event.clientX - drag.x, y: drag.view.y + event.clientY - drag.y };
    applyTransform(controls, state);
  }
  pointerUp(event) {
    const { state, controls } = this.runtime;
    if (state.drag?.pointerId !== event.pointerId) return;
    state.drag = null;
    controls.canvas.classList.remove("is-dragging");
    if (controls.canvas.hasPointerCapture(event.pointerId)) controls.canvas.releasePointerCapture(event.pointerId);
  }
  wheel(event) {
    const { state, controls } = this.runtime;
    if (!state.tree || !state.context.visible) return;
    event.preventDefault();
    event.stopPropagation();
    const rect = controls.canvas.getBoundingClientRect();
    const unit = event.deltaMode === 1 ? WHEEL_LINE_PIXELS : event.deltaMode === 2 ? rect.height : 1;
    if (event.ctrlKey) {
      const focus = { x: event.clientX - rect.left, y: event.clientY - rect.top };
      this.zoom(event.deltaY > 0 ? -ZOOM_STEP : ZOOM_STEP, focus);
      return;
    }
    state.view = panView(state.view, event.deltaX * unit, event.deltaY * unit);
    applyTransform(controls, state);
  }
};

// src/shell.js
function infoButton(message) {
  const node = element("button", "ui-info");
  node.type = "button";
  node.setAttribute("aria-label", message);
  node.setAttribute("aria-expanded", "false");
  const tip = element("span", "ui-info-tip", message);
  tip.setAttribute("aria-hidden", "true");
  const toggle = (open) => node.setAttribute("aria-expanded", String(open));
  node.addEventListener("click", () => toggle(node.getAttribute("aria-expanded") !== "true"));
  node.addEventListener("blur", () => toggle(false));
  node.addEventListener("keydown", (event) => {
    if (event.key === "Escape") toggle(false);
  });
  return { node, tip };
}
function buildToolbar(actions) {
  const toolbar = element("header", "ct-toolbar");
  const title = element("span", "ct-title");
  const info = infoButton("\u771F\u5B9E Provider \u6D88\u606F\u6811");
  info.node.append(icon("info", 14), info.tip);
  title.append(element("strong", "", "\u5BF9\u8BDD\u6811"), info.node);
  const badge = element("span", "ct-badge", "\u5F85\u52A0\u8F7D");
  const refresh = button("ui-button is-ghost is-icon ct-icon-button", "", "\u8BFB\u53D6\u5BF9\u8BDD\u6811");
  refresh.title = "\u663E\u5F0F\u8BFB\u53D6\u5F53\u524D\u4F1A\u8BDD\u7684\u5B8C\u6574\u5BF9\u8BDD\u6811";
  refresh.append(icon("refresh"));
  refresh.addEventListener("click", actions.load);
  toolbar.append(title, badge, refresh);
  return { toolbar, badge, refresh };
}
function buildFilters(actions) {
  const filters = element("div", "ct-filters");
  const search = element("input", "ct-search");
  search.type = "search";
  search.placeholder = "\u641C\u7D22\u8282\u70B9";
  search.setAttribute("aria-label", "\u641C\u7D22\u5BF9\u8BDD\u6811\u8282\u70B9");
  search.addEventListener("input", () => actions.query(search.value));
  const segments = element("div", "ct-segments");
  segments.setAttribute("role", "group");
  segments.setAttribute("aria-label", "\u5BF9\u8BDD\u6811\u8303\u56F4");
  const all = button("", "\u5168\u90E8");
  const active = button("", "\u5F53\u524D\u8DEF\u5F84");
  all.addEventListener("click", () => actions.mode("all"));
  active.addEventListener("click", () => actions.mode("active"));
  segments.append(all, active);
  const field = element("label", "ct-search-field");
  field.append(icon("search", 14), search);
  filters.append(field, segments);
  const role = element("label", "ct-role-filter");
  const checkbox = element("input");
  checkbox.type = "checkbox";
  checkbox.addEventListener("change", () => actions.agents(checkbox.checked));
  role.append(checkbox, document.createTextNode("\u663E\u793A Agent \u8282\u70B9"));
  return { filters, search, all, active, role, checkbox };
}
function buildCanvas(actions) {
  const canvas = element("div", "ct-canvas");
  canvas.setAttribute("role", "tree");
  canvas.setAttribute("aria-label", "\u5BF9\u8BDD\u8282\u70B9");
  canvas.tabIndex = -1;
  const stage = element("div", "ct-stage");
  const zoom = element("div", "ct-zoom");
  zoom.setAttribute("data-tree-control", "");
  const minus = button("", "", "\u7F29\u5C0F\u5BF9\u8BDD\u6811");
  minus.append(icon("minus", 14));
  const reset = button("", "85%", "\u5B9A\u4F4D\u5F53\u524D\u8DEF\u5F84");
  const plus = button("", "", "\u653E\u5927\u5BF9\u8BDD\u6811");
  plus.append(icon("plus", 14));
  minus.addEventListener("click", () => actions.zoom(-0.1));
  reset.addEventListener("click", actions.reset);
  plus.addEventListener("click", () => actions.zoom(0.1));
  zoom.append(minus, reset, plus);
  canvas.append(stage, zoom);
  canvas.addEventListener("pointerdown", actions.pointerDown);
  canvas.addEventListener("pointermove", actions.pointerMove);
  canvas.addEventListener("pointerup", actions.pointerUp);
  canvas.addEventListener("pointercancel", actions.pointerUp);
  canvas.addEventListener("wheel", actions.wheel, { passive: false });
  return { canvas, stage, minus, reset, plus };
}
function buildEmpty(actions) {
  const empty = element("section", "ct-empty");
  const emptyTitle = element("strong");
  const emptyDetail = element("span");
  const mark = element("span", "ct-empty-mark");
  mark.append(icon("tree", 20));
  const load = button("ui-button is-primary ct-action", "\u52A0\u8F7D\u5B8C\u6574\u5BF9\u8BDD\u6811");
  load.addEventListener("click", actions.load);
  empty.append(mark, emptyTitle, emptyDetail, load);
  return { empty, emptyTitle, emptyDetail, load };
}
function createShell(root, actions) {
  const shell = element("section", "ct-root");
  shell.setAttribute("aria-label", "\u5BF9\u8BDD\u6811");
  const toolbar = buildToolbar(actions);
  const filters = buildFilters(actions);
  const notice = element("div", "ct-notice");
  notice.setAttribute("role", "status");
  const summary = element("div", "ct-summary");
  const empty = buildEmpty(actions);
  const canvas = buildCanvas(actions);
  const inspector = element("article", "ct-inspector");
  shell.append(toolbar.toolbar, filters.filters, filters.role, notice, summary, empty.empty, canvas.canvas, inspector);
  root.replaceChildren(shell);
  return { shell, notice, summary, inspector, ...toolbar, ...filters, ...empty, ...canvas };
}

// src/theme.js
var themeStyles = `
:root {
  --d-canvas: #f7f7f8; --d-surface: #ffffff; --d-subtle: #f0f0f2; --d-hover: #eaeaed;
  --d-text: #18181b; --d-muted: #62626b; --d-border: #dcdce1; --d-accent: #0169cc; --d-fill: #0169cc;
  --d-danger: #b42318; --d-success: #187344; --d-warning: #8a5700;
}
@media (prefers-color-scheme: dark) {
  :root {
    --d-canvas: #111113; --d-surface: #19191c; --d-subtle: #232327; --d-hover: #2d2d33;
    --d-text: #f4f4f5; --d-muted: #a1a1aa; --d-border: #35353c; --d-accent: #67a5e0; --d-fill: #0169cc;
    --d-danger: #ff938a; --d-success: #7ad6a0; --d-warning: #e9bd70;
  }
}
:root {
  --ui-canvas: var(--xsec-window-background, var(--d-canvas));
  --ui-surface: var(--xsec-content-surface, var(--d-surface));
  --ui-subtle: var(--xsec-bg-subtle, var(--d-subtle));
  --ui-hover: var(--xsec-bg-hover, var(--d-hover));
  --ui-text: var(--xsec-text-primary, var(--d-text));
  --ui-muted: var(--xsec-text-secondary, var(--d-muted));
  --ui-border: var(--xsec-border-default, var(--d-border));
  --ui-accent: var(--xsec-accent, var(--d-accent));
  --ui-accent-fill: var(--xsec-text-accent, var(--d-fill));
  --ui-on-accent: var(--xsec-on-accent, #ffffff);
  --ui-danger: var(--xsec-status-error, var(--d-danger));
  --ui-success: var(--xsec-status-success, var(--d-success));
  --ui-warning: var(--xsec-status-warning, var(--d-warning));
  --ui-radius: var(--xsec-radius-md, 8px);
  --ui-radius-panel: var(--xsec-radius-lg, 12px);
  /* \u6D3E\u751F\u8272\u5148\u7ED9\u5B9E\u5FC3\u515C\u5E95\uFF1B\u652F\u6301 color-mix() \u7684\u5F15\u64CE\u7531\u4E0B\u9762\u7684 @supports \u6362\u6210\u534A\u900F\u660E\u6DF7\u8272\u3002 */
  --ui-hairline: var(--ui-border);
  --ui-faint: var(--ui-muted);
  --ui-accent-hover: var(--ui-accent-fill);
  --ui-accent-soft: var(--ui-subtle);
  --ui-active-border: var(--ui-accent);
  --ui-danger-soft: var(--ui-subtle);
  --ui-success-soft: var(--ui-subtle);
  --ui-warning-soft: var(--ui-subtle);
  --ui-pressed: var(--ui-hover);
  --ui-selection: var(--ui-hover);
  --ui-scrollbar: var(--ui-border);
  --ui-dot: var(--ui-border);
  --ui-shadow: 0 8px 24px rgb(0 0 0 / 12%), 0 1px 2px rgb(0 0 0 / 8%);
  --ui-font: -apple-system, BlinkMacSystemFont, "Segoe UI", "PingFang SC", "Microsoft YaHei", "Noto Sans CJK SC", system-ui, sans-serif;
  --ui-mono: ui-monospace, "SF Mono", "Cascadia Mono", Consolas, "Liberation Mono", monospace;
  --ui-ease: cubic-bezier(.2, 0, 0, 1);
  background: var(--ui-surface);
  color: var(--ui-text);
  font: 14px/1.45 var(--ui-font);
  -webkit-font-smoothing: antialiased;
}
/* \u534A\u900F\u660E\u6DF7\u8272\u53EA\u5728\u5F15\u64CE\u8BA4\u5F97 color-mix() \u65F6\u8986\u76D6\u4E0A\u9762\u7684\u5B9E\u5FC3\u515C\u5E95\u3002\u58F0\u660E\u91CC\u5E26 var()\uFF0C\u65E7 WebView \u4F1A\u5728\u8BA1\u7B97\u503C\u65F6\u6574\u6761\u5931\u6548\uFF0C\u6240\u4EE5\u5FC5\u987B\u5305\u5728 @supports \u91CC\u3002 */
@supports (color: color-mix(in srgb, red 50%, blue)) {
  :root {
    --ui-hairline: color-mix(in srgb, var(--ui-text) 10%, transparent);
    --ui-faint: color-mix(in srgb, var(--ui-muted) 72%, var(--ui-surface));
    --ui-accent-hover: color-mix(in srgb, var(--ui-accent-fill) 88%, var(--ui-text));
    --ui-accent-soft: color-mix(in srgb, var(--ui-accent) 14%, transparent);
    --ui-active-border: color-mix(in srgb, var(--ui-accent) 55%, var(--ui-border));
    --ui-danger-soft: color-mix(in srgb, var(--ui-danger) 12%, transparent);
    --ui-success-soft: color-mix(in srgb, var(--ui-success) 14%, transparent);
    --ui-warning-soft: color-mix(in srgb, var(--ui-warning) 16%, transparent);
    --ui-pressed: color-mix(in srgb, var(--ui-hover) 80%, var(--ui-text));
    --ui-selection: color-mix(in srgb, var(--ui-accent) 28%, transparent);
    --ui-scrollbar: color-mix(in srgb, var(--ui-muted) 40%, transparent);
    --ui-dot: color-mix(in srgb, var(--ui-muted) 26%, transparent);
  }
}
*, *::before, *::after { box-sizing: border-box; }
html, body, [data-xsec-plugin-root] { min-width: 0; min-height: 100%; margin: 0; }
button, textarea, input { font: inherit; color: inherit; }
button { -webkit-tap-highlight-color: transparent; }
:focus-visible { outline: 2px solid var(--ui-accent); outline-offset: 1px; }
::selection { background: var(--ui-selection); }
* { scrollbar-width: thin; scrollbar-color: var(--ui-scrollbar) transparent; }

/* \u6309\u94AE\uFF1A\u9ED8\u8BA4\u7070\u5E95\uFF0C\u4E3B\u64CD\u4F5C\u5F3A\u8C03\u8272\u5B9E\u5FC3\uFF0C\u56FE\u6807\u6309\u94AE\u900F\u660E\u5E95\u3002\u9AD8\u5EA6 32\uFF0C\u4E0E Desktop \u7684\u7D27\u51D1\u5BC6\u5EA6\u4E00\u81F4\u3002 */
.ui-button {
  display: inline-flex; align-items: center; justify-content: center; gap: 6px;
  height: 32px; padding: 0 12px; border: 0; border-radius: var(--ui-radius);
  background: var(--ui-subtle); color: var(--ui-text); font-weight: 500; white-space: nowrap; cursor: pointer;
  transition: background-color .12s var(--ui-ease), color .12s var(--ui-ease), opacity .12s var(--ui-ease);
}
.ui-button:hover:not(:disabled) { background: var(--ui-hover); }
.ui-button:active:not(:disabled) { background: var(--ui-pressed); }
.ui-button:disabled { cursor: not-allowed; opacity: .45; }
.ui-button.is-primary { background: var(--ui-accent-fill); color: var(--ui-on-accent); }
.ui-button.is-primary:hover:not(:disabled) { background: var(--ui-accent-hover); }
.ui-button.is-ghost { background: transparent; color: var(--ui-muted); }
.ui-button.is-ghost:hover:not(:disabled) { background: var(--ui-hover); color: var(--ui-text); }
.ui-button.is-icon { width: 32px; padding: 0; }
.ui-button[aria-busy="true"] svg { animation: ui-spin .9s linear infinite; }
.ui-button svg { flex: 0 0 auto; }

/* \u63D0\u793A\u6761\u53EA\u7528\u4E8E\u9519\u8BEF\uFF1B\u6210\u529F\u7684\u786E\u8BA4\u7528\u5E95\u90E8\u7684\u72B6\u6001\u6C14\u6CE1\u3002 */
.ui-notice {
  display: flex; align-items: flex-start; gap: 8px; margin: 8px 12px 0; padding: 8px 12px;
  border-radius: var(--ui-radius); background: var(--ui-danger-soft); color: var(--ui-danger); overflow-wrap: anywhere;
}
.ui-notice svg { flex: 0 0 auto; margin-top: 2px; }
.ui-notice span { flex: 1; min-width: 0; }
.ui-notice .ui-button { height: 26px; padding: 0 8px; font-size: 12px; margin: -2px 0; background: transparent; color: inherit; box-shadow: inset 0 0 0 1px currentColor; }
.ui-toast {
  position: fixed; left: 50%; bottom: 16px; z-index: 5; transform: translateX(-50%);
  display: flex; align-items: center; gap: 8px; max-width: calc(100% - 32px); padding: 7px 12px 7px 10px;
  border: 1px solid var(--ui-hairline); border-radius: 999px; background: var(--ui-surface); color: var(--ui-text);
  box-shadow: var(--ui-shadow); animation: ui-rise .2s var(--ui-ease);
}
.ui-toast svg { flex: 0 0 auto; color: var(--ui-success); }
.ui-toast span { overflow: hidden; text-overflow: ellipsis; white-space: nowrap; }

/* \u24D8\uFF1A\u60AC\u505C\u3001\u952E\u76D8\u805A\u7126\u6216\u70B9\u6309\u65F6\u5C55\u5F00\u8BF4\u660E\u3002 */
.ui-info {
  position: relative; display: grid; flex: 0 0 auto; width: 24px; height: 24px; place-items: center; padding: 0; border: 0;
  border-radius: 50%; background: transparent; color: var(--ui-muted); cursor: help;
}
.ui-info:hover, .ui-info[aria-expanded="true"] { background: var(--ui-hover); color: var(--ui-text); }
.ui-info-tip {
  display: none; position: absolute; top: calc(100% + 6px); left: 0; z-index: 6; width: max-content; max-width: min(240px, 70vw);
  padding: 6px 10px; border: 1px solid var(--ui-hairline); border-radius: var(--ui-radius); background: var(--ui-surface);
  color: var(--ui-text); box-shadow: var(--ui-shadow); font-size: 12px; font-weight: 400; line-height: 1.5; text-align: left; white-space: normal;
}
.ui-info:hover .ui-info-tip, .ui-info:focus-visible .ui-info-tip, .ui-info[aria-expanded="true"] .ui-info-tip { display: block; }

.ui-empty { display: grid; justify-items: center; align-content: center; gap: 10px; min-height: 220px; padding: 32px 24px; color: var(--ui-muted); text-align: center; }
.ui-empty-mark { display: grid; width: 40px; height: 40px; place-items: center; border-radius: var(--ui-radius-panel); background: var(--ui-subtle); color: var(--ui-muted); }
.ui-empty strong { color: var(--ui-text); font-size: 14px; font-weight: 600; }
.ui-empty.is-error .ui-empty-mark { background: var(--ui-danger-soft); color: var(--ui-danger); }
.ui-empty p { max-width: 320px; margin: 0; overflow-wrap: anywhere; }

.ui-skeleton { display: grid; gap: 10px; padding: 12px 16px; }
.ui-skeleton span {
  display: block; height: 14px; border-radius: 4px;
  background: linear-gradient(90deg, var(--ui-subtle) 25%, var(--ui-hover) 50%, var(--ui-subtle) 75%) 0 0 / 200% 100%;
  animation: ui-shimmer 1.4s linear infinite;
}
.ui-skeleton span:nth-child(3n + 1) { width: 62%; }
.ui-skeleton span:nth-child(3n + 2) { width: 84%; }
.ui-skeleton span:nth-child(3n) { width: 46%; }

@keyframes ui-spin { to { transform: rotate(360deg); } }
@keyframes ui-shimmer { to { background-position: -200% 0; } }
@keyframes ui-rise { from { opacity: 0; transform: translate(-50%, 6px); } }
@media (prefers-reduced-motion: reduce) {
  *, *::before, *::after { animation: none !important; transition: none !important; }
}
`;

// src/styles.js
var STYLES = `${themeStyles}
html,body,[data-xsec-plugin-root]{width:100%;height:100%}
body{overflow:hidden;background:var(--ui-surface);color:var(--ui-text)}
.ct-root{display:flex;width:100%;height:100%;min-width:0;flex-direction:column;overflow:auto;background:var(--ui-surface);color:var(--ui-text)}
.ct-root>:not(.ct-toolbar){margin:0 12px}
.ct-root>:not(.ct-toolbar):not([hidden])~:not([hidden]){margin-top:10px}
.ct-root>.ct-toolbar+*{margin-top:12px}
.ct-root>:last-child{margin-bottom:12px}

/* \u9762\u677F\u5934\uFF1A\u6807\u9898\u5728\u5DE6\u3001\u72B6\u6001\u548C\u64CD\u4F5C\u5728\u53F3\uFF0C\u6EDA\u52A8\u65F6\u7559\u5728\u9876\u90E8\u3002 */
.ct-toolbar{position:sticky;top:0;z-index:4;display:flex;align-items:center;gap:8px;height:52px;flex:0 0 auto;padding:0 8px 0 12px;border-bottom:1px solid var(--ui-hairline);background:var(--ui-surface)}
.ct-title{display:flex;flex:1;min-width:0;align-items:center;gap:6px}
.ct-title strong{overflow:hidden;font-size:14px;font-weight:600;text-overflow:ellipsis;white-space:nowrap}
.ct-badge{display:inline-flex;height:22px;align-items:center;padding:0 8px;border-radius:999px;background:var(--ui-subtle);color:var(--ui-muted);font-size:12px;font-weight:600;white-space:nowrap}
.ct-badge.is-ready,.ct-badge.is-cached{background:var(--ui-success-soft);color:var(--ui-success)}
.ct-badge.is-error,.ct-badge.is-unsupported{background:var(--ui-danger-soft);color:var(--ui-danger)}
.ct-badge.is-requires_restore{background:var(--ui-warning-soft);color:var(--ui-warning)}
.ct-action.is-primary{background:var(--ui-accent-fill);color:var(--ui-on-accent)}
.ct-action.is-primary:hover:not(:disabled){background:var(--ui-accent-hover)}

/* \u7B5B\u9009\uFF1A\u641C\u7D22\u3001\u8303\u56F4\u5206\u6BB5\u3001Agent \u8282\u70B9\u5F00\u5173\u3002 */
.ct-filters{display:grid;min-width:0;grid-template-columns:minmax(0,1fr) auto;gap:8px}
.ct-search-field{position:relative;display:block;min-width:0}
.ct-search-field svg{position:absolute;top:50%;left:10px;transform:translateY(-50%);color:var(--ui-faint);pointer-events:none}
.ct-search{width:100%;height:32px;padding:0 10px 0 32px;border:1px solid transparent;border-radius:var(--ui-radius);outline:0;background:var(--ui-subtle);color:var(--ui-text);transition:border-color .12s var(--ui-ease),background-color .12s var(--ui-ease)}
.ct-search::placeholder{color:var(--ui-muted)}
.ct-search:focus{border-color:var(--ui-accent);background:var(--ui-surface)}
.ct-search:disabled{opacity:.5}
.ct-segments{display:flex;gap:2px;padding:2px;border-radius:var(--ui-radius);background:var(--ui-subtle)}
.ct-segments button{min-width:56px;height:28px;padding:0 10px;border:0;border-radius:6px;background:transparent;color:var(--ui-muted);font-weight:500;cursor:pointer;transition:background-color .12s var(--ui-ease),color .12s var(--ui-ease)}
.ct-segments button:hover:not(:disabled){color:var(--ui-text)}
.ct-segments button[aria-pressed="true"]{background:var(--ui-surface);color:var(--ui-text);box-shadow:0 1px 2px rgb(0 0 0 / 14%),0 0 0 1px var(--ui-hairline)}
.ct-role-filter{display:flex;width:max-content;align-items:center;gap:8px;color:var(--ui-text);cursor:pointer}
.ct-role-filter input{display:grid;width:16px;height:16px;flex:0 0 auto;margin:0;place-items:center;border:1.5px solid var(--ui-muted);border-radius:4px;background:transparent;appearance:none;-webkit-appearance:none;cursor:inherit;transition:background-color .12s var(--ui-ease),border-color .12s var(--ui-ease)}
.ct-role-filter input:checked{border-color:var(--ui-accent);background:var(--ui-accent-fill) url("data:image/svg+xml,%3Csvg xmlns='http://www.w3.org/2000/svg' viewBox='0 0 16 16' fill='none' stroke='%23fff' stroke-width='2' stroke-linecap='round' stroke-linejoin='round'%3E%3Cpath d='M3.5 8.5l3 3 6-6.5'/%3E%3C/svg%3E") center / 12px no-repeat}
.ct-role-filter input:disabled{opacity:.5}
.ct-role-filter:has(input:disabled){color:var(--ui-faint);cursor:not-allowed}
.ct-summary{color:var(--ui-muted);font-size:12px;font-variant-numeric:tabular-nums}
.ct-summary[hidden]{display:none}
button:disabled{cursor:not-allowed;opacity:.45}

.ct-notice{padding:8px 10px;border-radius:var(--ui-radius);background:var(--ui-warning-soft);color:var(--ui-warning);line-height:1.5;overflow-wrap:anywhere}
.ct-notice.is-error{background:var(--ui-danger-soft);color:var(--ui-danger)}
.ct-notice[hidden]{display:none}
.ct-empty{display:grid;min-height:240px;place-content:center;justify-items:center;gap:8px;padding:32px 24px;text-align:center}
.ct-empty-mark{display:grid;width:40px;height:40px;place-items:center;margin-bottom:4px;border-radius:var(--ui-radius-panel);background:var(--ui-subtle);color:var(--ui-muted)}
.ct-empty strong{font-size:14px;font-weight:600}
.ct-empty span{max-width:320px;color:var(--ui-muted);line-height:1.55}
.ct-empty .ct-action{margin-top:8px}
.ct-empty[hidden],.ct-empty .ct-action[hidden]{display:none}

/* \u753B\u5E03\uFF1A\u70B9\u9635\u5E95\uFF0C\u8282\u70B9\u662F\u5361\u7247\uFF0C\u5F53\u524D\u8DEF\u5F84\u7528\u5F3A\u8C03\u8272\u8FDE\u7EBF\u3002 */
.ct-canvas{position:relative;height:clamp(220px,48vh,520px);min-height:220px;flex:0 0 auto;overflow:hidden;overscroll-behavior:contain;border:1px solid var(--ui-hairline);border-radius:var(--ui-radius-panel);outline:none;background-color:var(--ui-canvas);background-image:radial-gradient(circle,var(--ui-dot) 1px,transparent 1px);background-size:16px 16px;cursor:grab;touch-action:none;user-select:none}
.ct-canvas[hidden]{display:none}
.ct-canvas.is-dragging{cursor:grabbing}
.ct-canvas:focus-visible{border-color:var(--ui-accent)}
.ct-stage{position:absolute;top:0;left:0;transform-origin:0 0;will-change:transform}
.ct-links{position:absolute;inset:0;overflow:visible;pointer-events:none}
.ct-links path{fill:none;stroke:var(--ui-border);stroke-linecap:round;stroke-width:1.5;vector-effect:non-scaling-stroke}
.ct-links path.is-active{stroke:var(--ui-accent);stroke-width:2}
.ct-node{position:absolute;top:0;left:0;display:grid;width:166px;height:66px;grid-template-rows:16px minmax(0,1fr) 14px;gap:1px;overflow:hidden;padding:7px 10px;border:1px solid var(--ui-border);border-radius:var(--ui-radius);background:var(--ui-surface);box-shadow:0 1px 2px rgb(0 0 0 / 6%);color:var(--ui-muted);cursor:pointer;text-align:left;transform-origin:0 0;transition:border-color .12s var(--ui-ease),box-shadow .12s var(--ui-ease),opacity .12s var(--ui-ease)}
.ct-node:disabled{opacity:1}
.ct-node:hover{border-color:var(--ui-muted)}
.ct-node:focus-visible{outline:2px solid var(--ui-accent);outline-offset:1px}
.ct-node.is-active{border-color:var(--ui-active-border)}
.ct-node.is-selected{border-color:var(--ui-accent);box-shadow:0 0 0 3px var(--ui-accent-soft),0 4px 12px rgb(0 0 0 / 10%)}
.ct-node.is-dimmed{opacity:.28}
.ct-node-meta{display:flex;align-items:center;gap:5px;color:var(--ui-muted);font-size:10px;font-weight:500;line-height:14px}
.ct-node-meta::before{content:"";width:6px;height:6px;flex:0 0 auto;border-radius:50%;background:var(--ui-faint)}
.ct-node.role-user .ct-node-meta::before{background:var(--ui-accent)}
.ct-node-meta i{margin-left:auto;padding:0 6px;border-radius:999px;background:var(--ui-accent-soft);color:var(--ui-accent);font-style:normal}
.ct-node strong{min-width:0;overflow:hidden;color:var(--ui-text);font-size:11.5px;font-weight:600;line-height:16px;text-overflow:ellipsis;white-space:nowrap}
.ct-node small{color:var(--ui-muted);font-size:10px;font-variant-numeric:tabular-nums;line-height:13px}
.ct-zoom{position:absolute;z-index:2;right:8px;bottom:8px;display:flex;align-items:center;gap:2px;padding:2px;border:1px solid var(--ui-hairline);border-radius:var(--ui-radius);background:var(--ui-surface);box-shadow:var(--ui-shadow);touch-action:manipulation}
.ct-zoom button{display:grid;min-width:26px;height:26px;place-items:center;padding:0 6px;border:0;border-radius:6px;background:transparent;color:var(--ui-muted);font-size:12px;font-variant-numeric:tabular-nums;cursor:pointer}
.ct-zoom button:hover:not(:disabled){background:var(--ui-hover);color:var(--ui-text)}

/* \u68C0\u67E5\u5668\uFF1A\u9009\u4E2D\u8282\u70B9\u7684\u5361\u7247\u3002 */
.ct-inspector{display:grid;min-width:0;gap:10px;padding:12px;border:1px solid var(--ui-hairline);border-radius:var(--ui-radius-panel);background:var(--ui-surface)}
.ct-inspector[hidden]{display:none}
.ct-inspector header{display:flex;min-width:0;align-items:center;justify-content:space-between;gap:8px}
.ct-tags{display:flex;min-width:0;flex-wrap:wrap;gap:6px}
.ct-tag{display:inline-block;max-width:100%;height:22px;padding:0 8px;overflow:hidden;border-radius:999px;background:var(--ui-subtle);color:var(--ui-muted);font-size:12px;font-weight:600;line-height:22px;text-overflow:ellipsis;vertical-align:top;white-space:nowrap}
.ct-tag.is-current{background:var(--ui-accent-soft);color:var(--ui-accent)}
.ct-preview{max-height:8em;margin:0;overflow:auto;color:var(--ui-text);line-height:1.6;overflow-wrap:anywhere;white-space:pre-wrap}
.ct-facts,.ct-context dl{display:grid;min-width:0;grid-template-columns:minmax(56px,max-content) minmax(0,1fr);gap:6px 16px;margin:0}
.ct-facts dt,.ct-context dt{color:var(--ui-muted)}
.ct-facts dd,.ct-context dd{min-width:0;margin:0;overflow:hidden;color:var(--ui-text);font-variant-numeric:tabular-nums;text-overflow:ellipsis;white-space:nowrap}
.ct-facts dd[title]{font:13px/1.55 var(--ui-mono)}
.ct-context-toggle{display:flex;width:100%;align-items:center;gap:6px;padding:10px 0 0;border:0;border-top:1px solid var(--ui-hairline);background:transparent;color:var(--ui-text);font-weight:600;text-align:left;cursor:pointer}
.ct-context-toggle svg{color:var(--ui-muted);transition:transform .12s var(--ui-ease)}
.ct-context-toggle[aria-expanded="true"] svg{transform:rotate(90deg)}
.ct-context{display:grid;min-width:0;gap:10px;padding:12px;border-radius:var(--ui-radius);background:var(--ui-subtle)}
.ct-context[hidden]{display:none}
.ct-context .ct-tag{background:var(--ui-surface)}
.ct-pills{display:flex;min-width:0;flex-wrap:wrap;align-items:center;gap:6px}
.ct-pills strong{margin-right:4px;color:var(--ui-muted);font-weight:400}
.ct-context-note{color:var(--ui-muted);font-size:12px;line-height:1.5}
@media(max-width:360px){.ct-filters{grid-template-columns:1fr}.ct-segments button{flex:1}.ct-inspector header{align-items:flex-start;flex-direction:column}}
@media(max-height:420px){.ct-canvas{height:220px}}
@media(prefers-reduced-motion:reduce){.ct-stage{will-change:auto}}
`;
function installStyles() {
  if (document.getElementById("xsec-conversation-tree-styles")) return;
  const style = document.createElement("style");
  style.id = "xsec-conversation-tree-styles";
  style.textContent = STYLES;
  document.head.append(style);
}

// src/controller.js
function isRecord2(value) {
  return Boolean(value) && typeof value === "object" && !Array.isArray(value);
}
var ConversationTreeController = class {
  constructor(host, requests = {}) {
    this.host = host;
    this.onRead = requests.readTree ?? null;
    this.onNavigate = requests.navigateTree ?? null;
    this.root = null;
    this.controls = null;
    this.state = null;
    this.disposed = false;
    this.lastContextRevision = null;
    this.hostContext = void 0;
    this.snapshot = void 0;
    this.themeSubscription = null;
    this.interactions = new ConversationTreeInteractions(this);
    this.actions = {
      load: () => void this.load(),
      navigate: (entryId) => void this.navigate(entryId),
      ...this.interactions.actions()
    };
  }
  render() {
    if (!this.controls) return null;
    try {
      const graph = graphModel(this.state);
      this.state.selectedId = graph?.selectedId ?? null;
      const selected = selectedModel(this.state, graph);
      renderView({ controls: this.controls, state: this.state, graph, selected, actions: this.actions });
      return graph;
    } catch (value) {
      this.state.error = `\u6E32\u67D3\u5BF9\u8BDD\u6811\u5931\u8D25\uFF1A${errorMessage(value)}`;
      renderFatal(this.controls, this.state.error);
      return null;
    }
  }
  contextWithSnapshot(value) {
    if (this.snapshot === void 0 || !isRecord2(value)) return value;
    if (value.workspace !== void 0 && !isRecord2(value.workspace)) return value;
    return {
      ...value,
      workspace: { ...value.workspace ?? {}, session: this.snapshot?.session ?? null }
    };
  }
  updateContext(value) {
    this.hostContext = value;
    this.applyContext(this.contextWithSnapshot(value));
  }
  updateSnapshot(snapshot) {
    this.snapshot = snapshot;
    if (this.state) this.applyContext(this.contextWithSnapshot(this.hostContext));
  }
  snapshotFailed(value) {
    this.snapshot = null;
    if (!this.state) return;
    this.applyContext(this.contextWithSnapshot(this.hostContext));
    this.state.error = `\u8BFB\u53D6\u5BF9\u8BDD\u6811\u6570\u636E\u5931\u8D25\uFF1A${errorMessage(value)}`;
    this.render();
  }
  applyContext(value) {
    const revision = contextRevision(value);
    if (revision === this.lastContextRevision) return;
    this.lastContextRevision = revision;
    if (isHiddenContext(value)) {
      this.suspend(value);
      return;
    }
    const next = this.parseUpdatedContext(value);
    if (!next) return;
    const currentId = this.state.context.sessionId ?? this.state.tree?.sessionId;
    const nextId = next.sessionId ?? next.tree?.sessionId;
    const changed = nextId !== currentId && (!next.truncated || Boolean(nextId));
    const previousViewRevision = treeViewRevision(this.state.tree);
    const requestStale = requestAuthorityRevision(this.state.context) !== requestAuthorityRevision(next);
    if (requestStale) this.state.generation += 1;
    this.state.context = next;
    if (requestStale) this.state.loading = false;
    if (requestStale) this.state.navigating = false;
    this.state.error = null;
    this.state.notice = null;
    if (changed) this.resetSessionState(next);
    else this.applyContextTree(next);
    const viewChanged = changed || previousViewRevision !== treeViewRevision(this.state.tree);
    this.render();
    if (viewChanged) this.interactions.resetView();
  }
  parseUpdatedContext(value) {
    try {
      return parseContext(value);
    } catch (error) {
      const drag = this.state.drag;
      this.state.generation += 1;
      Object.assign(this.state, contextFailurePatch({
        context: this.state.context,
        raw: value,
        message: errorMessage(error)
      }));
      this.releaseDrag(drag);
      this.render();
      return null;
    }
  }
  suspend(value) {
    const drag = this.state.drag;
    this.state.generation += 1;
    this.state.context = { ...this.state.context, raw: value, visible: false };
    this.state.loading = false;
    this.state.navigating = false;
    this.state.drag = null;
    this.releaseDrag(drag);
    this.render();
  }
  releaseDrag(drag) {
    if (drag && this.controls?.canvas.hasPointerCapture(drag.pointerId)) {
      this.controls.canvas.releasePointerCapture(drag.pointerId);
    }
    this.controls?.canvas.classList.remove("is-dragging");
  }
  resetSessionState(context) {
    Object.assign(this.state, {
      tree: context.tree,
      treeHash: context.treeHash,
      source: sourceState(context),
      loadedTree: false,
      navigationBaseHash: null,
      selectedId: null,
      query: "",
      mode: "all",
      showAgentMessages: false,
      view: { x: 24, y: 24, scale: DEFAULT_SCALE },
      error: null
    });
  }
  applyContextTree(context) {
    const restoresAuthority = this.state.loadedTree && (!this.state.navigationBaseHash || context.treeHash !== this.state.navigationBaseHash);
    if (context.tree && (!this.state.loadedTree || restoresAuthority)) {
      Object.assign(this.state, {
        tree: context.tree,
        treeHash: context.treeHash,
        loadedTree: false,
        navigationBaseHash: null,
        error: null
      });
    } else if (context.truncated) {
      this.state.treeHash = null;
    } else if (!context.sessionId) {
      Object.assign(this.state, {
        tree: null,
        treeHash: null,
        loadedTree: false,
        navigationBaseHash: null,
        selectedId: null
      });
    } else if (!this.state.loadedTree) {
      this.state.tree = null;
      this.state.treeHash = null;
    }
    this.state.source = sourceState(context, this.state.loadedTree && Boolean(this.state.tree));
  }
  requestFence() {
    return { generation: ++this.state.generation, sessionId: this.state.context.sessionId };
  }
  isCurrent(fence) {
    return isRequestCurrent({ disposed: this.disposed, state: this.state, fence });
  }
  async load() {
    if (!canStartRead({
      disposed: this.disposed,
      loading: this.state.loading,
      navigating: this.state.navigating,
      readSupported: canReadTree(this.state.context),
      visible: this.state.context.visible
    })) return;
    const navigationBaseHash = this.state.treeHash;
    const fence = this.requestFence();
    Object.assign(this.state, { loading: true, error: null, notice: null });
    console.info("conversation-tree.read.started");
    this.render();
    let replacedTree = false;
    try {
      const response = await this.onRead();
      if (!this.isCurrent(fence)) return;
      this.acceptReadResponse(response, navigationBaseHash);
      replacedTree = response.status === "ready";
      console.info("conversation-tree.read.completed", { status: response.status });
    } catch (value) {
      if (this.isCurrent(fence)) {
        console.error("conversation-tree.read.failed", { message: errorMessage(value) });
        this.state.error = `\u8BFB\u53D6\u5BF9\u8BDD\u6811\u5931\u8D25\uFF1A${errorMessage(value)}`;
      }
    }
    if (!this.isCurrent(fence)) return;
    this.state.loading = false;
    this.render();
    if (replacedTree) this.interactions.resetView();
  }
  acceptReadResponse(response, navigationBaseHash) {
    Object.assign(this.state, readResponsePatch(response, this.state.context.sessionId, navigationBaseHash));
    this.lastContextRevision = null;
  }
  async navigate(entryId) {
    if (!canStartNavigation({ disposed: this.disposed, loading: this.state.loading, navigating: this.state.navigating, visible: this.state.context.visible })) return;
    try {
      await this.performNavigation(entryId);
    } catch (value) {
      console.error("conversation-tree.navigate.failed", { message: errorMessage(value) });
      this.state.error = `\u5207\u6362\u5206\u652F\u5931\u8D25\uFF1A${errorMessage(value)}`;
      this.state.navigating = false;
      this.render();
    }
  }
  navigationRequest(entryId) {
    const graph = graphModel(this.state);
    const selected = selectedModel(this.state, graph);
    if (!selected || selected.selected.entryId !== entryId) {
      throw new Error("conversation_tree_navigation_selection_mismatch");
    }
    if (selected.navigationBlock) throw new Error(selected.navigationBlock);
    if (selected.target.block) throw new Error(selected.target.block);
    if (selected.target.current) throw new Error("\u8BE5\u8282\u70B9\u5DF2\u5728\u5F53\u524D\u5206\u652F\u4E0A");
    if (!this.state.treeHash) throw new Error("conversation_tree_missing_tree_hash");
    return { targetEntryId: selected.target.targetEntryId, expectedTreeHash: this.state.treeHash };
  }
  async performNavigation(entryId) {
    const request = this.navigationRequest(entryId);
    const fence = this.requestFence();
    Object.assign(this.state, { navigating: true, error: null });
    console.info("conversation-tree.navigate.started");
    this.render();
    let response;
    try {
      response = await this.onNavigate(request);
    } catch (error) {
      if (this.isCurrent(fence)) throw error;
      return;
    }
    if (!this.isCurrent(fence)) return;
    this.acceptNavigation(response, request.targetEntryId, request.expectedTreeHash, entryId);
    console.info("conversation-tree.navigate.completed");
    this.state.navigating = false;
    this.render();
    this.interactions.resetView();
  }
  acceptNavigation(response, targetEntryId, navigationBaseHash, selectedId = targetEntryId) {
    Object.assign(this.state, {
      tree: validateNavigationTree(response?.result, this.state.context.sessionId, targetEntryId),
      treeHash: null,
      loadedTree: true,
      navigationBaseHash,
      source: { availability: "ready", label: "\u5DF2\u5207\u6362" },
      notice: "\u5206\u652F\u5DF2\u5207\u6362\uFF1B\u7B49\u5F85\u5BBF\u4E3B\u53D1\u5E03\u65B0\u7684\u6743\u5A01\u6811\u6458\u8981\u3002",
      selectedId
    });
  }
  applyTheme(theme) {
    document.documentElement.dataset.xsecTheme = theme?.["color-mode"] === "light" ? "light" : "dark";
  }
  async mount(nextRoot, initialContext) {
    this.root = nextRoot;
    installStyles();
    this.hostContext = initialContext;
    const mergedContext = this.contextWithSnapshot(initialContext);
    const context = parseMountContext(mergedContext);
    this.lastContextRevision = contextRevision(mergedContext);
    this.state = initialControllerState(context, sourceState(context));
    this.controls = createShell(this.root, this.actions);
    const mode = getComputedStyle(document.documentElement).getPropertyValue("--xsec-color-mode").trim();
    this.applyTheme({ "color-mode": mode });
    this.themeSubscription = this.host.onTheme?.((theme) => this.applyTheme(theme));
    this.render();
    if (this.state.tree) this.interactions.resetView();
    console.info("conversation-tree.mount", { treeAvailable: Boolean(this.state.tree) });
  }
  async update(nextContext) {
    if (!this.disposed) this.updateContext(nextContext);
  }
  async dispose() {
    console.debug("conversation-tree.dispose");
    this.disposed = true;
    if (this.state) this.state.generation += 1;
    this.themeSubscription?.dispose();
    this.root?.replaceChildren();
  }
};
function createController(host, requests) {
  console.debug("conversation-tree.activate", { apiVersion: host.apiVersion });
  return new ConversationTreeController(host, requests);
}

// src/snapshot-stream.js
var SNAPSHOT_VERSION = 1;
var MAX_PACKET_BYTES = 48 * 1024;
var MAX_PACKET_COUNT = 16384;
var decoder = new TextDecoder();
function record(value, name) {
  if (!value || typeof value !== "object" || Array.isArray(value)) {
    throw new Error(`conversation_tree_invalid_${name}`);
  }
  return value;
}
function integer(value, name, minimum, maximum) {
  if (!Number.isInteger(value) || value < minimum || value > maximum) {
    throw new Error(`conversation_tree_invalid_${name}`);
  }
  return value;
}
function parsePacket(payload) {
  if (!(payload instanceof ArrayBuffer) || payload.byteLength > MAX_PACKET_BYTES) {
    throw new Error("conversation_tree_invalid_snapshot_packet");
  }
  let value;
  try {
    value = JSON.parse(decoder.decode(payload));
  } catch {
    throw new Error("conversation_tree_invalid_snapshot_packet");
  }
  const packet = record(value, "snapshot_packet");
  if (packet.version !== SNAPSHOT_VERSION || typeof packet.payload !== "string") {
    throw new Error("conversation_tree_invalid_snapshot_packet");
  }
  const count = integer(packet.count, "snapshot_count", 1, MAX_PACKET_COUNT);
  return {
    revision: integer(packet.revision, "snapshot_revision", 1, Number.MAX_SAFE_INTEGER),
    index: integer(packet.index, "snapshot_index", 0, count - 1),
    count,
    payload: packet.payload
  };
}
function parseSnapshot(value) {
  const snapshot = record(value, "snapshot");
  if (snapshot.version !== SNAPSHOT_VERSION || snapshot.session !== null && !record(snapshot.session, "session")) {
    throw new Error("conversation_tree_invalid_snapshot");
  }
  return snapshot;
}
var ConversationTreeSnapshotReceiver = class {
  constructor() {
    this.completedRevision = 0;
    this.current = null;
  }
  accept(payload) {
    const packet = parsePacket(payload);
    if (packet.revision <= this.completedRevision) return void 0;
    if (!this.current || packet.revision > this.current.revision) {
      this.current = { revision: packet.revision, count: packet.count, chunks: new Array(packet.count) };
    }
    if (packet.revision !== this.current.revision || packet.count !== this.current.count) return void 0;
    this.current.chunks[packet.index] = packet.payload;
    if (this.current.chunks.includes(void 0)) return void 0;
    const completed = this.current;
    this.current = null;
    let snapshot;
    try {
      snapshot = parseSnapshot(JSON.parse(completed.chunks.join("")));
    } catch {
      throw new Error("conversation_tree_invalid_snapshot");
    }
    this.completedRevision = completed.revision;
    return snapshot;
  }
};
export {
  ConversationTreeSnapshotReceiver,
  activeLeafId,
  activePath,
  canStartRead,
  createController,
  fitTree,
  focusPath,
  graphModel,
  isRequestCurrent,
  layoutTree,
  matchesQuery,
  navigationBlock,
  navigationTarget,
  nodeDepths,
  orderedNodeIds,
  panView,
  parentMap,
  parseContext,
  preferredSelection,
  queryMatches,
  readResponsePatch,
  treePath,
  validateTree,
  visibleMessages,
  zoomView
};
export function activate(host) {
  async function readTree() { return host.request("xsec.conversation-tree.read", {}); }
  async function navigateTree(request) { return host.request("xsec.conversation-tree.navigate", request); }
  const controller = createController(host);
  const snapshots = new ConversationTreeSnapshotReceiver();
  const snapshotSubscription = host.onData("xsec.conversation-tree.snapshot", (payload) => {
    try {
      const snapshot = snapshots.accept(payload);
      if (snapshot) controller.updateSnapshot(snapshot);
    } catch (error) {
      console.error("conversation-tree.snapshot.failed", { message: error instanceof Error ? error.message : String(error) });
      controller.snapshotFailed(error);
    }
  });
  controller.onRead = readTree;
  controller.onNavigate = navigateTree;
  return {
    mount(root, context) { return controller.mount(root, context); },
    update(context) { return controller.update(context); },
    async dispose() { snapshotSubscription.dispose(); await controller.dispose(); },
  };
}
