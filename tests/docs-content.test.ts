import {describe, expect, it} from "vitest";
import {sections} from "../apps/docs/content";
import {componentDocs, guides, navigation, parseBlocks, registryCommand, searchPages, version} from "../apps/docs/lib/content";
describe("文档内容和导航", () => {
  it("保留旧文档正文和地址，章节不丢失代码块", () => {
    for (const section of sections) {
      const page = guides.find(page => page.href === `/docs/${section.slug}`)!;
      expect(page).toBeDefined();
      expect(page.chapters.flatMap(chapter => chapter.blocks)).toEqual(parseBlocks(section.body));
      expect(new Set(page.chapters.map(chapter => chapter.id)).size).toBe(page.chapters.length);
    }
  });
  it("核心组件与导航地址唯一，安装使用固定版本", () => {
    expect(componentDocs).toHaveLength(11);
    expect(new Set(navigation.map(page => page.href)).size).toBe(navigation.length);
    expect(version).toBe("0.12.0");
    expect(registryCommand("agent-chat")).toContain(`/r/${version}/agent-chat.json`);
    expect(registryCommand("agent-client-tools")).toContain(`/r/${version}/agent-client-tools.json`);
    expect(registryCommand("agent-advisor")).toContain(`/r/${version}/agent-advisor.json`);
    expect(componentDocs.every(page => page.code.includes(`import {${page.symbol}}`))).toBe(true);
  });
  it("AG-UI 指南覆盖 8 个章节并正确解析表格、列表、子标题与代码块", () => {
    const agUi = guides.find(page => page.href === "/docs/ag-ui")!;
    expect(agUi.chapters).toHaveLength(8);
    expect(agUi.chapters.every(chapter => chapter.blocks.length >= 4)).toBe(true);
    const allBlocks = agUi.chapters.flatMap(chapter => chapter.blocks);
    expect(allBlocks.some(block => block.kind === "table")).toBe(true);
    expect(allBlocks.some(block => block.kind === "list")).toBe(true);
    expect(allBlocks.some(block => block.kind === "heading")).toBe(true);
    expect(allBlocks.filter(block => block.kind === "code").length).toBeGreaterThanOrEqual(6);
    expect(agUi.chapters[0]!.blocks[0]!.value).toContain("AG-UI");
    expect(agUi.chapters[1]!.blocks[0]!.value).toContain("三层最小正交架构");
    expect(agUi.chapters[2]!.blocks[0]!.value).toContain("useAgentClientContext");
    expect(agUi.chapters[3]!.blocks[0]!.value).toContain("useAgentStateBridge");
    expect(agUi.chapters[4]!.blocks[0]!.value).toContain("useAgentFormBridge");
    expect(agUi.chapters[5]!.blocks[0]!.value).toContain("并发操作");
    expect(agUi.chapters[6]!.blocks[0]!.value).toContain("L1 纯函数原语");
    expect(agUi.chapters[7]!.blocks[0]!.value).toContain("ClientToolDispatcher");
  });
  it("支持正文检索、多词匹配及空结果", () => {
    expect(searchPages("单次使用令牌").some(page => page.href.startsWith("/docs/authentication"))).toBe(true);
    expect(searchPages("短期 token")[0]?.href).toContain("/docs/authentication");
    expect(searchPages("AG-UI").some(page => page.href.startsWith("/docs/ag-ui"))).toBe(true);
    expect(searchPages("AG-UI").some(page => page.href.startsWith("/components/client-tools"))).toBe(true);
    expect(searchPages("useAgentStateBridge").some(page => page.href.startsWith("/docs/ag-ui"))).toBe(true);
    expect(searchPages("evaluateNavigationGuard").some(page => page.href.startsWith("/docs/ag-ui"))).toBe(true);
    expect(searchPages("conflict_user_edited").some(page => page.href.startsWith("/docs/ag-ui"))).toBe(true);
    expect(searchPages("嵌套深度 24").some(page => page.href.startsWith("/docs/ag-ui"))).toBe(true);
    expect(searchPages("16 KiB").some(page => page.href.startsWith("/docs/ag-ui"))).toBe(true);
    expect(searchPages("permission_denied").some(page => page.href.startsWith("/docs/ag-ui"))).toBe(true);
    expect(searchPages("enableStreamProbe").some(page => page.href.startsWith("/docs/ag-ui"))).toBe(true);
    expect(searchPages("collectionOps").some(page => page.href.startsWith("/components/client-tools"))).toBe(true);
    expect(searchPages("RootAdvisorHost").some(page => page.href.startsWith("/components/advisor"))).toBe(true);
    expect(searchPages("AgentFilePreviewsProvider").some(page => page.href.startsWith("/docs/installation"))).toBe(true);
    expect(searchPages("FilePreview").some(page => page.href.startsWith("/docs/installation"))).toBe(true);
    expect(searchPages("聊天")[0]?.href).toContain("/components/chat");
    expect(searchPages("WebSocket token").some(page => page.href.startsWith("/docs/authentication"))).toBe(true);
    expect(searchPages("zzz-no-document")).toEqual([]);
    expect(searchPages("").every(page => !page.href.includes("#"))).toBe(true);
  });
});
