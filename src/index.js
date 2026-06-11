/**
 * src/index.js — Root entry point cho tất cả Forge backend functions.
 *
 * Forge runtime ánh xạ handler path trong manifest.yml theo cú pháp:
 *   "index.generateStaleReport"  →  export generateStaleReport từ ./report
 *   "index.handler"              →  export handler từ ./resolvers
 *
 * Tách mỗi concern ra module riêng giữ code gọn gàng và dễ maintain.
 */

// Handler cho scheduledTrigger và webtrigger
export { generateStaleReport } from './report';

// Handler cho resolver (được gọi bởi frontend qua invoke())
export { handler } from './resolvers';
