/**
 * Two-way messaging between the app and a sandboxed HTML app (an iframe without same-origin
 * access). Every message is `{ channel: 'inour', type, payload }`.
 *
 * Inside the page, `window.inour` offers:
 *   inour.on(type, fn)      receive: 'init' (first data), 'update' (new data)
 *   inour.post(type, data)  send any action to the app
 *   inour.send(text)        shortcut: send a chat message to the agent
 * Pages loaded by URL can speak the same protocol with plain postMessage, starting with 'ready'.
 */
export const BRIDGE_CHANNEL = 'inour'

export interface BridgeMessage {
  channel: typeof BRIDGE_CHANNEL
  type: string
  payload?: unknown
}

export const isBridgeMessage = (data: unknown): data is BridgeMessage =>
  typeof data === 'object' &&
  data !== null &&
  (data as BridgeMessage).channel === BRIDGE_CHANNEL &&
  typeof (data as BridgeMessage).type === 'string'

export const BRIDGE_CLIENT = `<script>(function(){var h={};function post(t,p){parent.postMessage({channel:"${BRIDGE_CHANNEL}",type:t,payload:p},"*")}window.inour={on:function(t,f){(h[t]=h[t]||[]).push(f)},post:post,send:function(text){post("send",{text:text})}};addEventListener("message",function(e){if(e.source!==parent)return;var d=e.data;if(!d||d.channel!=="${BRIDGE_CHANNEL}")return;(h[d.type]||[]).forEach(function(f){f(d.payload)})});addEventListener("DOMContentLoaded",function(){post("ready")})})();</script>`

/** Puts the bridge client first in the page, so it exists before the page's own scripts. */
export function withBridge(html: string): string {
  const head = html.match(/<head[^>]*>/i)
  if (head) return html.replace(head[0], head[0] + BRIDGE_CLIENT)
  return BRIDGE_CLIENT + html
}
