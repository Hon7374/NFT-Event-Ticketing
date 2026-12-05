import mongoose, { Schema } from 'mongoose';
import { eventSearchFields, eventSearchIndexName } from '../services/event-search-index.js';
import { rateLimitCollection } from '../services/mongo-rate-limit.js';
// Fail requests promptly during an outage; the MongoDB driver still reconnects.
mongoose.set('bufferCommands', false);
mongoose.set('autoCreate', false);
mongoose.set('autoIndex', false);

const eventSchema = new Schema({
  metadataId: { type: String, required: true, unique: true }, scope: { type: String, required: true, index: true },
  eventId: { type: String }, organizer: { type: String, required: true, index: true },
  metadataURI: { type: String, required: true }, name: { type: String, required: true },
  description: { type: String, required: true }, location: { type: String, required: true }, image: { type: String, required: true },
  category: { type: String, required: true }, createdTx: String,
  searchIndexVersion: { type: Number, select: false }, searchGrams: { type: [String], default: undefined, select: false },
}, { timestamps: true });
eventSchema.index({ scope: 1, eventId: 1 }, { unique: true, partialFilterExpression: { eventId: { $type: 'string' } } });
eventSchema.index({ scope: 1, searchIndexVersion: 1, searchGrams: 1 }, { name: eventSearchIndexName,
  partialFilterExpression: { eventId: { $type: 'string' } } });
eventSchema.pre('validate', function () {
  if (!this.isNew && !['name', 'description', 'location'].some(field => this.isModified(field))) return;
  if ([this.name, this.description, this.location].some(field => typeof field !== 'string')) return;
  this.set(eventSearchFields(this));
});
export const EventModel = mongoose.model('Event', eventSchema);
export const UserModel = mongoose.model('User', new Schema({ address: { type: String, required: true, unique: true }, lastLogin: Date }, { timestamps: true }));
const nonceSchema = new Schema({ nonce: { type: String, required: true, unique: true }, address: { type: String, required: true }, scope: { type: String, required: true }, message: { type: String, required: true }, expiresAt: { type: Date, required: true } });
nonceSchema.index({ expiresAt: 1 }, { expireAfterSeconds: 0 });
export const NonceModel = mongoose.model('AuthNonce', nonceSchema);
const sessionSchema = new Schema({ tokenHash: { type: String, required: true, unique: true }, address: { type: String, required: true }, scope: { type: String, required: true }, expiresAt: { type: Date, required: true } });
sessionSchema.index({ expiresAt: 1 }, { expireAfterSeconds: 0 });
export const SessionModel = mongoose.model('Session', sessionSchema);
const txSchema = new Schema({ scope: { type: String, required: true }, transactionHash: { type: String, required: true }, logIndex: { type: Number, required: true }, blockNumber: { type: Number, required: true }, blockHash: String, type: { type: String, required: true }, eventId: String, tokenId: String, buyer: String, quantity: Number, totalPaid: String, payload: Schema.Types.Mixed }, { timestamps: true });
txSchema.index({ scope: 1, transactionHash: 1, logIndex: 1 }, { unique: true });
txSchema.index({ scope: 1, type: 1, eventId: 1 });
txSchema.index({ scope: 1, type: 1, 'payload.owner': 1, blockNumber: -1, logIndex: -1 }, { partialFilterExpression: { type: 'TicketRefunded' } });
export const TransactionModel = mongoose.model('TransactionLog', txSchema);
const checkinSchema = new Schema({ scope: { type: String, required: true }, eventId: { type: String, required: true }, tokenId: { type: String, required: true }, staff: { type: String, required: true }, result: { type: String, required: true }, transactionHash: String, logIndex: Number, blockNumber: Number }, { timestamps: true });
checkinSchema.index({ scope: 1, transactionHash: 1, logIndex: 1 }, { unique: true, partialFilterExpression: { transactionHash: { $type: 'string' } } });
export const CheckinLogModel = mongoose.model('CheckinLog', checkinSchema);
export const CursorModel = mongoose.model('SyncCursor', new Schema({ scope: { type: String, required: true, unique: true }, blockNumber: { type: Number, required: true }, blockHash: { type: String, required: true } }, { timestamps: true }));
const evidenceSchema = new Schema({
  scope: { type: String, required: true }, eventId: { type: String, required: true },
  tokenId: { type: String, required: true }, owner: { type: String, required: true },
  commitment: { type: String, required: true }, salt: { type: String, required: true },
  description: { type: String, required: true, maxlength: 4000 },
  attachmentType: String, attachmentBase64: String,
}, { timestamps: true });
evidenceSchema.index({ scope: 1, eventId: 1, tokenId: 1 }, { unique: true });
export const DisputeEvidenceModel = mongoose.model('DisputeEvidence', evidenceSchema);
export async function initModels() {
  // Initialize the existing collections/index definitions only after connect().
  await Promise.all([EventModel, UserModel, NonceModel, SessionModel, TransactionModel, CheckinLogModel, CursorModel, DisputeEvidenceModel].map(async m => {
    await m.createCollection();
    await m.createIndexes();
  }));
  await mongoose.connection.db!.collection(rateLimitCollection).createIndex({ expiresAt: 1 }, { expireAfterSeconds: 0 });
}
