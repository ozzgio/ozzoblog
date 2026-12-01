import dynamic from "next/dynamic";
import { useColorModeValue } from "./ui/color-mode";
import NextLink from "next/link";
import ReactMarkdown from "react-markdown";
import { motion } from "framer-motion";
import {
  Box,
  Heading,
  Text,
  Code,
  Link,
  Table,
  Separator,
  List,
} from "@chakra-ui/react";
import { Prism as SyntaxHighlighter } from "react-syntax-highlighter";
import {
  oneDark,
  oneLight,
} from "react-syntax-highlighter/dist/cjs/styles/prism";
import YoutubeEmbed, { parseYouTubeId } from "./youtube-embed";
import { remarkPlugins } from "../libs/markdown-plugins.mjs";

const MermaidDiagram = dynamic(() => import("./mermaid-diagram"), {
  ssr: false,
});

const READING_FONT = "var(--font-merriweather), Georgia, serif";

// Several token colors in both bundled Prism themes fail WCAG AA against
// their own theme background -- verified per-token with a direct contrast
// calculation, then re-confirmed with axe-core, not assumed from the look
// of the color. Same hue/saturation kept for each, only lightness nudged
// enough to clear 4.5:1 with a small margin.
const accessibleOneDark = {
  ...oneDark,
  comment: { ...oneDark.comment, color: "hsl(220, 10%, 62%)" }, // was 2.86:1
  tag: { ...oneDark.tag, color: "hsl(355, 65%, 71%)" }, // was 4.38:1
  property: { ...oneDark.property, color: "hsl(355, 65%, 71%)" },
  symbol: { ...oneDark.symbol, color: "hsl(355, 65%, 71%)" },
};
const accessibleOneLight = {
  ...oneLight,
  comment: { ...oneLight.comment, color: "hsl(230, 4%, 44%)" },
  function: { ...oneLight.function, color: "hsl(221, 87%, 54%)" }, // was 3.87:1
  operator: { ...oneLight.operator, color: "hsl(221, 87%, 54%)" }, // same hue as function, same fix
  variable: { ...oneLight.variable, color: "hsl(221, 87%, 54%)" },
  "class-name": { ...oneLight["class-name"], color: "hsl(35, 99%, 32%)" }, // was 3.93:1
  "attr-name": { ...oneLight["attr-name"], color: "hsl(35, 99%, 32%)" },
  number: { ...oneLight.number, color: "hsl(35, 99%, 32%)" },
  boolean: { ...oneLight.boolean, color: "hsl(35, 99%, 32%)" },
  constant: { ...oneLight.constant, color: "hsl(35, 99%, 32%)" },
  atrule: { ...oneLight.atrule, color: "hsl(35, 99%, 32%)" },
  tag: { ...oneLight.tag, color: "hsl(5, 74%, 47%)" }, // was 3.51:1
  property: { ...oneLight.property, color: "hsl(5, 74%, 47%)" },
  symbol: { ...oneLight.symbol, color: "hsl(5, 74%, 47%)" },
};

// "article" is the full long-form reading size (article body, book notes
// fallback). "compact" is for shorter blurbs inside a card or arc entry.
// fontFamily is set explicitly on every text node here because Chakra's
// Text/UnorderedList/OrderedList components set their own font-family from
// the theme's body token, which wins over an inherited style from a parent
// wrapper -- inheriting Merriweather from an ancestor silently does nothing.
// paragraphMb/listSpacing/headingMt control vertical rhythm. "article" gets
// real breathing room between paragraphs, list items, and section breaks --
// a full-length essay packed at the same tight rhythm as a short card blurb
// reads as a wall of text. "compact" (arc entries, decision callouts) stays
// tighter since each block is already visually separated by the rail/label.
const SIZES = {
  article: {
    fontSize: "17px",
    lineHeight: "1.8",
    listFontSize: "16px",
    tableFontSize: "15px",
    paragraphMb: 6,
    listSpacing: 3,
    headingMt: { h1: 8, h2: 10, h3: 8, h4: 6 },
    // Chakra 3 "lg"/"md" heading presets are 18px/16px, smaller than the 17px
    // body, so essay sections need explicit steps above it.
    headingSize: { h1: "3xl", h2: "2xl", h3: "xl" },
  },
  compact: {
    fontSize: "15px",
    lineHeight: "1.75",
    listFontSize: "14px",
    tableFontSize: "14px",
    paragraphMb: 4,
    listSpacing: 2,
    headingMt: { h1: 6, h2: 6, h3: 5, h4: 4 },
    headingSize: { h1: "lg", h2: "md", h3: "sm" },
  },
};

const TABLE_CELL_HORIZONTAL_PADDING = 24;
const TABLE_MINIMUM_COLUMN_WIDTH = 48;
// 8px per character at the 15px article table size; scaled for other sizes
// so 14px compact tables are not estimated wider than they render.
const TABLE_CHARACTER_WIDTH_PER_PX = 8 / 15;

function markdownNodeText(node) {
  if (!node || typeof node !== "object") return "";
  if (typeof node.value === "string") return node.value;
  if (typeof node.alt === "string") return node.alt;
  return Array.isArray(node.children)
    ? node.children.map(markdownNodeText).join("")
    : "";
}

function tableContentMinWidth(tableNode, characterWidth) {
  const tableChildren = Array.isArray(tableNode?.children)
    ? tableNode.children
    : [];
  const rows = tableChildren.flatMap((child) => {
    if (child.type === "tableRow" || child.tagName === "tr") return [child];
    return Array.isArray(child.children)
      ? child.children.filter(
          (row) => row.type === "tableRow" || row.tagName === "tr",
        )
      : [];
  });
  const columnWidths = [];

  rows.forEach((row) => {
    const cells = Array.isArray(row.children)
      ? row.children.filter(
          (cell) =>
            cell.type === "tableCell" ||
            cell.tagName === "td" ||
            cell.tagName === "th",
        )
      : [];
    cells.forEach((cell, columnIndex) => {
      const words = markdownNodeText(cell).match(/\S+/g) || [];
      const longestWord = words.reduce(
        (length, word) => Math.max(length, word.length),
        0,
      );
      const readableWidth = Math.max(
        TABLE_MINIMUM_COLUMN_WIDTH,
        longestWord * characterWidth + TABLE_CELL_HORIZONTAL_PADDING,
      );
      columnWidths[columnIndex] = Math.max(
        columnWidths[columnIndex] || 0,
        readableWidth,
      );
    });
  });

  return columnWidths.reduce((total, width) => total + width, 0);
}

export default function MarkdownProse({ children, size = "article" }) {
  const bodyColor = "fg";
  const headingColor = "fg";
  const quoteBorder = "accent.link";
  const quoteBg = "accent.subtle";
  const codeBg = "bg.subtle";
  const codeBorder = "border";
  const tableBorder = "border";
  const tableHeaderBg = "bg.subtle";
  const tableStripeBg = "bg.panel";
  const syntaxTheme = useColorModeValue(accessibleOneLight, accessibleOneDark);
  const {
    fontSize,
    lineHeight,
    listFontSize,
    tableFontSize,
    paragraphMb,
    listSpacing,
    headingMt,
    headingSize,
  } = SIZES[size] || SIZES.article;

  const components = {
    h1: ({ children }) => (
      <Heading
        as="h1"
        size={headingSize.h1}
        color={headingColor}
        mt={headingMt.h1}
        mb={4}
        lineHeight="1.3"
        fontFamily={READING_FONT}
      >
        {children}
      </Heading>
    ),
    // Section breaks (## Thesis, ## Decision, ...) get a quick fade+rise as
    // they scroll into view -- once only, no bounce, so it reads as the
    // section settling in rather than a decoration repeating on rescroll.
    h2: ({ children }) => (
      <motion.div
        initial={{ opacity: 0, y: 16 }}
        whileInView={{ opacity: 1, y: 0 }}
        viewport={{ once: true, margin: "-80px" }}
        transition={{ duration: 0.5, ease: "easeOut" }}
      >
        <Heading
          as="h2"
          size={headingSize.h2}
          color={headingColor}
          mt={headingMt.h2}
          mb={4}
          lineHeight="1.3"
          fontFamily={READING_FONT}
        >
          {children}
        </Heading>
      </motion.div>
    ),
    h3: ({ children }) => (
      <Heading
        as="h3"
        size={headingSize.h3}
        color={headingColor}
        mt={headingMt.h3}
        mb={3}
        lineHeight="1.4"
        fontFamily={READING_FONT}
      >
        {children}
      </Heading>
    ),
    h4: ({ children }) => (
      <Heading
        as="h4"
        size="xs"
        color={headingColor}
        mt={headingMt.h4}
        mb={2}
        textTransform="uppercase"
        letterSpacing="wider"
        fontFamily={READING_FONT}
      >
        {children}
      </Heading>
    ),
    p: ({ children }) => (
      <Text
        color={bodyColor}
        fontSize={fontSize}
        lineHeight={lineHeight}
        fontFamily={READING_FONT}
        mb={paragraphMb}
      >
        {children}
      </Text>
    ),
    strong: ({ children }) => (
      <Box fontWeight="semibold" color={headingColor} asChild>
        <strong>{children}</strong>
      </Box>
    ),
    em: ({ children }) => (
      <Box fontStyle="italic" asChild>
        <em>{children}</em>
      </Box>
    ),
    a: ({ href, children }) => {
      const isExternal = /^https?:\/\//.test(href || "");
      const linkProps = {
        textDecoration: "underline",
        textUnderlineOffset: "3px",
        fontWeight: "medium",
        wordBreak: "break-word",
      };
      if (isExternal) {
        return (
          <Link
            href={href}
            {...linkProps}
            target="_blank"
            rel="noopener noreferrer"
          >
            {children}
          </Link>
        );
      }
      return (
        <Link {...linkProps} asChild>
          <NextLink href={href}>{children}</NextLink>
        </Link>
      );
    },
    blockquote: ({ children }) => (
      <Box
        borderLeftWidth="3px"
        borderLeftColor={quoteBorder}
        bg={quoteBg}
        pl={4}
        py={2}
        my={paragraphMb}
        borderRadius="sm"
        fontFamily={READING_FONT}
      >
        {children}
      </Box>
    ),
    ul: ({ children }) => (
      <List.Root
        as="ul"
        gap={listSpacing}
        mb={paragraphMb}
        pl={5}
        color={bodyColor}
        fontSize={listFontSize}
        fontFamily={READING_FONT}
      >
        {children}
      </List.Root>
    ),
    ol: ({ children }) => (
      <List.Root
        as="ol"
        listStyleType="decimal"
        gap={listSpacing}
        mb={paragraphMb}
        pl={5}
        color={bodyColor}
        fontSize={listFontSize}
        fontFamily={READING_FONT}
      >
        {children}
      </List.Root>
    ),
    li: ({ children }) => (
      <List.Item lineHeight={lineHeight}>{children}</List.Item>
    ),
    table: ({ children, node }) => {
      const contentMinWidth = tableContentMinWidth(
        node,
        parseFloat(tableFontSize) * TABLE_CHARACTER_WIDTH_PER_PX,
      );
      const mobileMinWidth = Math.max(
        contentMinWidth,
        TABLE_MINIMUM_COLUMN_WIDTH,
      );

      return (
        <Table.ScrollArea
          w="100%"
          maxW="100%"
          role="region"
          aria-label="Markdown data table. Scroll horizontally on smaller screens."
          tabIndex={0}
          mb={paragraphMb}
          overflowX="auto"
          overflowY="hidden"
          whiteSpace="normal"
          borderWidth="1px"
          borderColor={tableBorder}
          borderRadius="md"
          css={{
            WebkitOverflowScrolling: "touch",
          }}
        >
          <Table.Root
            aria-label="Markdown data table"
            w="fit-content"
            minW={{ base: `max(100%, ${mobileMinWidth}px)`, md: "100%" }}
            size={size === "compact" ? "sm" : "md"}
            variant="line"
            whiteSpace="normal"
            css={{
              tableLayout: "auto",
            }}
          >
            {children}
          </Table.Root>
        </Table.ScrollArea>
      );
    },
    thead: ({ children }) => (
      <Table.Header bg={tableHeaderBg}>{children}</Table.Header>
    ),
    tbody: ({ children }) => (
      <Table.Body
        css={{
          "& tr:nth-of-type(even)": { bg: tableStripeBg },
        }}
      >
        {children}
      </Table.Body>
    ),
    tr: ({ children }) => <Table.Row>{children}</Table.Row>,
    th: ({ children, style }) => (
      <Table.ColumnHeader
        scope="col"
        px={{ base: 3, md: 4 }}
        py={3}
        bg={tableHeaderBg}
        color={headingColor}
        borderColor={tableBorder}
        borderBottomWidth="2px"
        fontFamily={READING_FONT}
        fontSize={tableFontSize}
        lineHeight="1.4"
        textTransform="none"
        letterSpacing="normal"
        textAlign={style?.textAlign}
        whiteSpace="normal"
        wordBreak="break-word"
      >
        {children}
      </Table.ColumnHeader>
    ),
    td: ({ children, style }) => (
      <Table.Cell
        px={{ base: 3, md: 4 }}
        py={3}
        color={bodyColor}
        borderColor={tableBorder}
        borderBottomWidth="1px"
        fontFamily={READING_FONT}
        fontSize={tableFontSize}
        lineHeight={lineHeight}
        verticalAlign="top"
        textAlign={style?.textAlign}
        whiteSpace="normal"
        wordBreak="break-word"
      >
        {children}
      </Table.Cell>
    ),
    hr: () => <Separator my={6} />,
    pre: ({ children }) => {
      const child = Array.isArray(children) ? children[0] : children;
      const className = child?.props?.className || "";
      const match = className.match(/language-([\w-]+)/);
      const language = match?.[1];
      const rawChildren = child?.props?.children;
      const codeText = Array.isArray(rawChildren)
        ? rawChildren.map((part) => String(part)).join("")
        : String(rawChildren || "");

      if (className === "language-mermaid") {
        const chart = codeText.trim();
        if (!chart) {
          return (
            <Box
              as="pre"
              bg={codeBg}
              p={4}
              borderRadius="md"
              overflowX="auto"
              mb={paragraphMb}
            >
              {children}
            </Box>
          );
        }
        return <MermaidDiagram chart={chart} />;
      }

      if (className === "language-youtube") {
        const videoUrl = codeText.trim();
        if (videoUrl && parseYouTubeId(videoUrl)) {
          return <YoutubeEmbed url={videoUrl} />;
        }
        // No recognizable URL: render the raw fence as a plain code block so
        // a malformed embed is visible, not silently dropped.
        return (
          <Box
            as="pre"
            bg={codeBg}
            p={4}
            borderRadius="md"
            overflowX="auto"
            mb={paragraphMb}
          >
            {children}
          </Box>
        );
      }

      if (language) {
        return (
          <Box
            mb={paragraphMb}
            borderWidth="1px"
            borderColor={codeBorder}
            borderRadius="md"
            overflow="hidden"
          >
            <SyntaxHighlighter
              language={language}
              style={syntaxTheme}
              PreTag="div"
              customStyle={{
                margin: 0,
                padding: "1rem",
                fontSize: "0.78rem",
                lineHeight: 1.7,
              }}
              codeTagProps={{
                style: {
                  fontFamily:
                    'ui-monospace, SFMono-Regular, Menlo, Monaco, Consolas, "Liberation Mono", "Courier New", monospace',
                },
              }}
            >
              {codeText.replace(/\n$/, "")}
            </SyntaxHighlighter>
          </Box>
        );
      }

      return (
        <Box
          as="pre"
          bg={codeBg}
          p={4}
          borderRadius="md"
          overflowX="auto"
          mb={paragraphMb}
          fontSize="xs"
          lineHeight="1.6"
        >
          {children}
        </Box>
      );
    },
    code: ({ children }) => (
      <Code bg={codeBg} px={1} borderRadius="sm" fontSize="xs">
        {children}
      </Code>
    ),
  };

  return (
    <ReactMarkdown components={components} remarkPlugins={remarkPlugins}>
      {children}
    </ReactMarkdown>
  );
}
