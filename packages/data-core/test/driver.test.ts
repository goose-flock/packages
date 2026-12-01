import { describeDriver } from '../src/testing.js';
import { openNodeMemoryDb } from '../src/node.js';

describeDriver(openNodeMemoryDb, 'node:sqlite memory');
