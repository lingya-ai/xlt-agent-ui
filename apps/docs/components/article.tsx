import Link from "next/link";
import type {ReactNode} from "react";
import {Fragment} from "react";
import {ArrowLeft, ArrowRight, ChevronRight} from "lucide-react";
import {navigation, type ContentBlock, type PageEntry} from "../lib/content";
import {CodeBlock} from "./highlight";
import {TableOfContents} from "./table-of-contents";

function renderInline(text: string): ReactNode {
  const tokens = text.split(/(`[^`]+`|\*\*[^*]+\*\*)/g);
  return tokens.map((token, index) => {
    if (token.startsWith("`") && token.endsWith("`") && token.length > 2) {
      return <code key={index}>{token.slice(1, -1)}</code>;
    }
    if (token.startsWith("**") && token.endsWith("**") && token.length > 4) {
      return <strong key={index}>{token.slice(2, -2)}</strong>;
    }
    return <Fragment key={index}>{token}</Fragment>;
  });
}

export function DocBlocks({blocks}: {blocks: ContentBlock[]}) {
  return <>
    {blocks.map((block, i) => {
      if (block.kind === "code") return <CodeBlock key={i} code={block.value} language={block.language}/>;
      if (block.kind === "heading") return <h3 key={i}>{renderInline(block.value)}</h3>;
      if (block.kind === "list") return <ul key={i} className="doc-list">{block.items.map((item, j) => <li key={j}>{renderInline(item)}</li>)}</ul>;
      if (block.kind === "table") return <div key={i} className="table-scroll"><table><thead><tr>{block.headers.map((header, j) => <th key={j}>{renderInline(header)}</th>)}</tr></thead><tbody>{block.rows.map((row, r) => <tr key={r}>{row.map((cell, c) => <td key={c}>{renderInline(cell)}</td>)}</tr>)}</tbody></table></div>;
      return <p key={i}>{renderInline(block.value)}</p>;
    })}
  </>;
}

export function Article({page, children}: {page: PageEntry; children?: ReactNode}) {
  const index = navigation.findIndex(item => item.href === page.href);
  const previous = navigation[index - 1];
  const next = navigation[index + 1];
  return <div className="article-layout"><article className="doc-article"><div className="breadcrumb"><Link href="/docs">文档</Link><ChevronRight size={12}/><span>{page.group}</span></div><header className="article-header"><h1>{page.title}</h1><p>{page.description}</p></header>{children ?? page.chapters.map(chapter => <section key={chapter.id} className="doc-section" aria-labelledby={chapter.id}><h2 id={chapter.id}><a href={`#${chapter.id}`}>{chapter.title}<span className="heading-anchor">#</span></a></h2><DocBlocks blocks={chapter.blocks}/></section>)}<nav className="page-pagination" aria-label="前后篇">{previous ? <Link href={previous.href}><small><ArrowLeft size={13}/>上一篇</small><strong>{previous.title}</strong></Link> : <span/>}{next && <Link href={next.href}><small>下一篇<ArrowRight size={13}/></small><strong>{next.title}</strong></Link>}</nav></article><TableOfContents headings={page.chapters}/></div>;
}
