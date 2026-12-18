// A product description, its headings, bullet points and bold words shown as such
// (utils/description.js), in place of the marks they were typed with
import { Fragment } from 'react';
import Box from '@mui/material/Box';
import Typography from '@mui/material/Typography';
import { descriptionBlocks } from '../utils/description.js';

function Runs({ runs }) {
  return runs.map((run, i) => {
    let node = run.text;
    if (run.italic) node = <em>{node}</em>;
    if (run.bold) node = <Box component="strong" sx={{ fontWeight: 700, color: 'text.primary' }}>{node}</Box>;
    return <Fragment key={i}>{node}</Fragment>;
  });
}

// The space above a block: more above a heading than below it, and a list close under the line
// that leads into it ("Key Benefits:")
function spaceAbove(block, before) {
  if (!before) return 0;
  if (block.type === 'heading') return 2.5;
  if (before.type === 'heading') return 0.75;
  if (block.type === 'list' && before.type === 'lines') return 0.5;
  return 1.5;
}

export default function Description({ text, color = 'text.secondary', lineHeight = 1.8 }) {
  const blocks = descriptionBlocks(text);
  return (
    <Box data-description sx={{ color, lineHeight }}>
      {blocks.map((block, i) => {
        const mt = spaceAbove(block, blocks[i - 1]);
        if (block.type === 'heading') {
          return <Typography key={i} component="h3" sx={{ mt, mb: 0, fontWeight: 700, fontSize: '1.05rem', lineHeight: 1.5, color: 'text.primary' }}><Runs runs={block.runs} /></Typography>;
        }
        if (block.type === 'rule') return <Box key={i} component="hr" sx={{ mt, mb: 0, border: 0, borderTop: 1, borderColor: 'divider' }} />;
        if (block.type === 'list') {
          return (
            <Box key={i} component={block.ordered ? 'ol' : 'ul'} start={block.ordered && block.start !== 1 ? block.start : undefined}
              sx={{ mt, mb: 0, pl: 3, '& li': { pl: 0.5 }, '& li + li': { mt: 0.25 }, '& li::marker': { color: 'primary.main' } }}>
              {block.items.map((item, j) => <Typography key={j} component="li" sx={{ color: 'inherit', lineHeight: 1.65 }}><Runs runs={item} /></Typography>)}
            </Box>
          );
        }
        return (
          <Typography key={i} sx={{ mt, mb: 0, color: 'inherit', lineHeight: 'inherit' }}>
            {block.lines.map((line, j) => <Fragment key={j}>{j > 0 && <br />}<Runs runs={line} /></Fragment>)}
          </Typography>
        );
      })}
    </Box>
  );
}
