// Every category and the module that holds its tools.
// A tool module default-exports an array of tool definitions:
//   { id, name, desc, keywords?: string[], accepts?: string[], render(container, ctx) }
// `accepts` lists MIME patterns ('image/*') or extensions ('.csv') that the home-page drop
// zone uses to suggest the tool. ctx = { file?: File, text?: string }.
import images from '../tools/images.js';
import pdf from '../tools/pdf.js';
import data from '../tools/data.js';
import developer from '../tools/developer.js';
import text from '../tools/text.js';
import design from '../tools/design.js';
import files from '../tools/files.js';
import utilities from '../tools/utilities.js';
import security from '../tools/security.js';
import media from '../tools/media.js';
import business from '../tools/business.js';
import social from '../tools/social.js';

export const categories = [
  { id: 'images', name: 'Images', desc: 'Compress, convert, resize, crop and clean up pictures.', tools: images },
  { id: 'pdf', name: 'PDF', desc: 'Merge, split, rotate and assemble PDF files.', tools: pdf },
  { id: 'data', name: 'Data', desc: 'Inspect and convert CSV and JSON.', tools: data },
  { id: 'developer', name: 'Developer', desc: 'Encoders, decoders, formatters and generators.', tools: developer },
  { id: 'text', name: 'Text', desc: 'Count, clean, transform and preview text.', tools: text },
  { id: 'design', name: 'Design', desc: 'Colors, gradients, shadows and contrast.', tools: design },
  { id: 'files', name: 'Files', desc: 'ZIP archives, hashes and file inspection.', tools: files },
  { id: 'utilities', name: 'Utilities', desc: 'Converters, calculators and QR codes.', tools: utilities },
  { id: 'security', name: 'Security', desc: 'Passwords, keys and redaction.', tools: security },
  { id: 'media', name: 'Media', desc: 'Inspect and trim audio and video.', tools: media },
  { id: 'business', name: 'Business', desc: 'Invoices and pricing calculators.', tools: business },
  { id: 'social', name: 'Social', desc: 'Post length checks and image sizes.', tools: social },
];

export const tools = categories.flatMap(c => c.tools.map(t => ({ ...t, category: c.id, categoryName: c.name })));
export const toolById = new Map(tools.map(t => [t.id, t]));

/** Does `file` match a tool's `accepts` list? */
export function accepts(tool, file) {
  if (!tool.accepts) return false;
  const name = file.name.toLowerCase(), type = file.type || '';
  return tool.accepts.some(a => a.startsWith('.') ? name.endsWith(a) : a.endsWith('/*') ? type.startsWith(a.slice(0, -1)) : type === a);
}
