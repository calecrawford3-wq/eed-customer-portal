import test from 'node:test';
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
const read = path => readFileSync(path, 'utf8');
test('Inbox is bounded by the shell rather than its own viewport height', () => {
  const layout = read('src/Layout.jsx'), messaging = read('src/pages/Messaging.jsx');
  assert.match(layout, /isInbox=currentPageName==='Communications'\|\|currentPageName==='Messaging'/);
  assert.match(layout, /flex-1 min-h-0 flex flex-col overflow-hidden elite-inbox-scroll/);
  assert.match(layout, /flex flex-col flex-1 min-h-0 overflow-hidden/);
  assert.doesNotMatch(messaging, /h-screen|100vh/);
  assert.match(messaging, /flex flex-col flex-1 min-h-0 min-w-0 overflow-hidden/);
});
test('Inbox tabs and conversation search stay outside the scrolling list', () => {
  const tabs = read('src/pages/Communications.jsx');
  const list = read('src/components/messaging/ConversationList.jsx');
  assert.doesNotMatch(tabs, /sticky top-/);
  assert.match(tabs, /bg-white shrink-0 print:hidden/);
  assert.match(list, /shrink-0 p-3 border-b/);
  assert.match(list, /data-inbox-conversation-scroll className="flex-1 min-h-0 min-w-0 overflow-y-auto overflow-x-hidden/);
  assert.doesNotMatch(list, /<ScrollArea/);
});
test('Safe area and raised bottom Create button leave the final row accessible', () => {
  const css = read('src/index.css');
  assert.match(css, /elite-inbox-scroll\.elite-mobile-nav-space\s*\{\s*padding-bottom: calc\(72px \+ env\(safe-area-inset-bottom, 0px\)\)/);
});
test('Thread, Calls and Emails each have a bounded scroll region', () => {
  assert.match(read('src/components/messaging/MessageThread.jsx'), /flex-1 min-h-0 overflow-y-auto/);
  assert.match(read('src/components/messaging/CallsView.jsx'), /<ScrollArea className="flex-1 min-h-0"/);
  assert.match(read('src/pages/Communications.jsx'), /flex-1 min-h-0 overflow-y-auto overscroll-contain"><Emails/);
  assert.match(read('src/pages/Emails.jsx'), /lg:max-h-\[62vh\] lg:overflow-y-auto/);
});
