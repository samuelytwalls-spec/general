// Tools for the 'developer' category.
import { textTool } from '../js/ui.js';
import { utf8ToBase64, base64ToUtf8 } from './lib/encoding.js';

export default [
  {
    id: 'base64', name: 'Base64 Encode / Decode', desc: 'Convert text to and from Base64, including URL-safe Base64.',
    keywords: ['b64', 'encode', 'decode', 'atob', 'btoa'], accepts: ['text/*'],
    render: (el, ctx) => textTool(el, {
      ctx, placeholder: 'Type or paste text…',
      options: [
        { id: 'mode', label: 'Mode', type: 'select', options: [['enc', 'Encode'], ['dec', 'Decode']] },
        { id: 'url', label: 'URL-safe', type: 'checkbox' },
      ],
      transform: (s, o) => o.mode === 'enc' ? utf8ToBase64(s, { urlSafe: o.url }) : base64ToUtf8(s),
    }),
  },
];
