import { test } from 'node:test';
import assert from 'node:assert/strict';
import { cameraErrorMessage } from '../src/lib/camera.js';
test('camera permission denial explains how to recover', () => { assert.match(cameraErrorMessage(new DOMException('denied', 'NotAllowedError')), /từ chối quyền/); });
test('missing camera is distinguished from denied permissions', () => { assert.match(cameraErrorMessage('NotFoundError: Requested device not found'), /không tìm thấy thiết bị/); });
test('busy camera retains manual JSON fallback', () => { assert.match(cameraErrorMessage(new DOMException('busy', 'NotReadableError')), /ứng dụng khác/); });
test('unknown camera error always explains the manual fallback', () => { assert.match(cameraErrorMessage(null), /JSON thủ công/); });
