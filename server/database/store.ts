import crypto from 'crypto';
import fs from 'fs';
import path from 'path';
import {
  CommitmentStatus,
  type ActionDraft,
  type AppNotification,
  type AuditEvent,
  type Commitment,
  type ConnectorRecord,
  type CustomGraphNode,
  type DependencyEdge,
  type EvaluationRunRecord,
  type EvidenceItem,
  type UserProfile,
} from '../../src/types/pact.ts';
import {buildDefaultConnectors, generateDemoDataset} from '../../demo-data/seed.ts';
import {getDownstreamActivityLabelsForCommitment} from '../engines/dependency.ts';
import {assessCommitmentRisk} from '../engines/risk.ts';
import {daysUntilDeadline} from '../engines/temporal.ts';
import {
  deleteAllUserBlobs,
  deleteEncryptedEvidenceBlob,
  writeEncryptedEvidenceBlob,
} from './blobStorage.ts';

export interface AuthAccountRecord {
  userId: string;
  email: string;
  displayName: string;
  passwordHash: string;
  createdAt: string;
}

export interface PactDatabaseShape {
  accounts: AuthAccountRecord[];
  users: UserProfile[];
  commitments: Commitment[];
  evidence: EvidenceItem[];
  customNodes: CustomGraphNode[];
  dependencies: DependencyEdge[];
  events: AuditEvent[];
  connectors: ConnectorRecord[];
  actions: ActionDraft[];
  notifications: AppNotification[];
  evaluations: EvaluationRunRecord[];
}

const DATA_DIR = path.resolve(process.cwd(), '.data');
const DB_FILE = path.join(DATA_DIR, 'pact-db.json');

function emptyDb(): PactDatabaseShape {
  return {
    accounts: [],
    users: [],
    commitments: [],
    evidence: [],
    customNodes: [],
    dependencies: [],
    events: [],
    connectors: [],
    actions: [],
    notifications: [],
    evaluations: [],
  };
}

class PactStore {
  private data: PactDatabaseShape;

  constructor() {
    this.data = this.loadFromDisk();
  }

  private loadFromDisk(): PactDatabaseShape {
    try {
      if (fs.existsSync(DB_FILE)) {
        const raw = fs.readFileSync(DB_FILE, 'utf-8');
        const parsed = JSON.parse(raw) as Partial<PactDatabaseShape>;
        return {
          ...emptyDb(),
          ...parsed,
        };
      }
    } catch (err) {
      console.error('Failed to read local store, starting fresh:', err);
    }
    return emptyDb();
  }

  /**
   * Atomically persists structured metadata to disk.
   * Propagates persistence errors loudly so API callers never report false success.
   */
  public save(): void {
    if (!fs.existsSync(DATA_DIR)) {
      fs.mkdirSync(DATA_DIR, {recursive: true, mode: 0o700});
    }
    const tmp = `${DB_FILE}.${process.pid}.${crypto.randomBytes(4).toString('hex')}.tmp`;
    try {
      fs.writeFileSync(tmp, JSON.stringify(this.data, null, 2), {encoding: 'utf-8', mode: 0o600});
      fs.renameSync(tmp, DB_FILE);
    } catch (err) {
      try {
        if (fs.existsSync(tmp)) fs.unlinkSync(tmp);
      } catch {
        // Ignore cleanup failure
      }
      throw new Error(
        `Persistence write failed: ${err instanceof Error ? err.message : 'unknown filesystem error'}`,
      );
    }
  }

  // --- AUTH ACCOUNTS ---
  public findAccountByEmail(email: string): AuthAccountRecord | undefined {
    const normalized = email.trim().toLowerCase();
    return this.data.accounts.find((a) => a.email === normalized);
  }

  public createAccount(params: {
    email: string;
    displayName: string;
    passwordHash: string;
  }): AuthAccountRecord {
    const normalized = params.email.trim().toLowerCase();
    if (this.findAccountByEmail(normalized)) {
      throw new Error('An account with this email already exists.');
    }
    const account: AuthAccountRecord = {
      userId: `acct_${crypto.randomBytes(10).toString('hex')}`,
      email: normalized,
      displayName: params.displayName.trim().slice(0, 80) || 'PACT Member',
      passwordHash: params.passwordHash,
      createdAt: new Date().toISOString(),
    };
    this.data.accounts.push(account);
    const user = this.ensureUser(account.userId, false, account.displayName);
    user.email = account.email;
    this.save();
    return account;
  }

  // --- USERS & PREFERENCES ---
  public ensureUser(userId: string, isGuest: boolean, displayName?: string): UserProfile {
    let user = this.data.users.find((u) => u.id === userId);
    if (!user) {
      user = {
        id: userId,
        displayName: displayName || (isGuest ? 'Guest Workspace' : 'PACT User'),
        email: null,
        isGuest,
        preferences: {
          language: 'en',
          timezone: 'Asia/Kolkata',
          theme: 'light',
          notificationFrequency: 'immediate',
          quietHoursEnabled: true,
          quietHoursStart: '22:00',
          quietHoursEnd: '07:30',
          dataRetentionDays: 365,
          aiProcessingConsent: true,
          demoMode: isGuest,
        },
        createdAt: new Date().toISOString(),
      };
      this.data.users.push(user);
      this.data.connectors.push(...buildDefaultConnectors(userId));
      this.save();
    } else {
      const hasConnectors = this.data.connectors.some((c) => c.userId === userId);
      if (!hasConnectors) {
        this.data.connectors.push(...buildDefaultConnectors(userId));
        this.save();
      }
    }
    return user;
  }

  public getUser(userId: string): UserProfile | undefined {
    return this.data.users.find((u) => u.id === userId);
  }

  public updateUserPreferences(
    userId: string,
    patch: Partial<UserProfile['preferences']> & {displayName?: string},
  ): UserProfile {
    const user = this.ensureUser(userId, userId.startsWith('guest_'));
    if (patch.displayName && patch.displayName.trim()) {
      user.displayName = patch.displayName.trim().slice(0, 80);
    }
    const {displayName: _dn, ...prefPatch} = patch;
    user.preferences = {...user.preferences, ...prefPatch};
    this.save();
    return user;
  }

  public recalculateUserRisks(userId: string): Commitment[] {
    const user = this.getUser(userId);
    const tz = user?.preferences.timezone ?? 'Asia/Kolkata';
    const userCommitments = this.data.commitments.filter((c) => c.userId === userId);
    const userEvidence = this.data.evidence.filter((e) => e.userId === userId);
    const userDeps = this.data.dependencies.filter((d) => d.userId === userId);
    const userNodes = this.data.customNodes.filter((n) => n.userId === userId);
    const userEvents = this.data.events.filter((e) => e.userId === userId);

    for (const c of userCommitments) {
      if (
        (c.status === CommitmentStatus.ACTIVE || c.status === CommitmentStatus.AT_RISK) &&
        c.deadline
      ) {
        const diff = daysUntilDeadline(c.deadline, tz);
        if (diff !== null && diff < 0) {
          c.status = CommitmentStatus.OVERDUE;
        }
      }

      const downstream = getDownstreamActivityLabelsForCommitment(
        c.id,
        userDeps,
        userNodes,
        userCommitments,
      );
      const revisionCount = userEvents.filter(
        (ev) => ev.commitmentId === c.id && ev.eventType === 'DEADLINE_REVISED',
      ).length;

      const assessment = assessCommitmentRisk({
        commitment: c,
        evidenceList: userEvidence,
        downstreamActivities: downstream,
        contradictoryUpdatesCount: revisionCount > 1 ? revisionCount - 1 : 0,
        timezone: tz,
      });

      c.riskScore = assessment.score;
      c.riskCategory = assessment.category;
      c.riskFactors = assessment.factors;

      if (c.status === CommitmentStatus.ACTIVE && c.riskScore >= 60) {
        c.status = CommitmentStatus.AT_RISK;
      }
    }

    this.save();
    return userCommitments;
  }

  public loadDemoDataForUser(userId: string, replaceExisting = false): void {
    const user = this.ensureUser(userId, userId.startsWith('guest_'));
    if (replaceExisting) {
      this.clearUserRecords(userId, false);
    } else {
      this.data.commitments = this.data.commitments.filter((c) => !(c.userId === userId && c.isDemo));
      this.data.evidence = this.data.evidence.filter((e) => !(e.userId === userId && e.isDemo));
      this.data.customNodes = this.data.customNodes.filter((n) => !(n.userId === userId && n.isDemo));
      this.data.dependencies = this.data.dependencies.filter((d) => !(d.userId === userId && d.isDemo));
    }

    const demo = generateDemoDataset(userId, user.preferences.timezone);
    const prefix = `${userId.slice(0, 12)}_`;
    const remapCommitmentId = (id: string) => `${prefix}${id}`;
    const remapNodeId = (id: string) =>
      id.startsWith('commitment:') ? `commitment:${prefix}${id.slice('commitment:'.length)}` : `${prefix}${id}`;

    for (const c of demo.commitments) {
      this.data.commitments.push({...c, id: remapCommitmentId(c.id)});
    }
    for (const e of demo.evidence) {
      this.data.evidence.push({
        ...e,
        id: `${prefix}${e.id}`,
        commitmentId: e.commitmentId ? remapCommitmentId(e.commitmentId) : null,
      });
    }
    for (const n of demo.customNodes) {
      this.data.customNodes.push({...n, id: `${prefix}${n.id}`});
    }
    for (const d of demo.dependencies) {
      this.data.dependencies.push({
        ...d,
        id: `${prefix}${d.id}`,
        sourceNodeId: remapNodeId(d.sourceNodeId),
        targetNodeId: remapNodeId(d.targetNodeId),
      });
    }
    for (const ev of demo.events) {
      this.data.events.push({
        ...ev,
        id: `${prefix}${ev.id}`,
        commitmentId: remapCommitmentId(ev.commitmentId),
      });
    }
    for (const n of demo.notifications) {
      this.data.notifications.push({
        ...n,
        id: `${prefix}${n.id}`,
        commitmentId: n.commitmentId ? remapCommitmentId(n.commitmentId) : null,
      });
    }

    user.preferences.demoMode = true;
    this.recalculateUserRisks(userId);
  }

  public clearUserRecords(userId: string, deleteProfile = false): void {
    deleteAllUserBlobs(userId);
    this.data.commitments = this.data.commitments.filter((c) => c.userId !== userId);
    this.data.evidence = this.data.evidence.filter((e) => e.userId !== userId);
    this.data.customNodes = this.data.customNodes.filter((n) => n.userId !== userId);
    this.data.dependencies = this.data.dependencies.filter((d) => d.userId !== userId);
    this.data.events = this.data.events.filter((e) => e.userId !== userId);
    this.data.actions = this.data.actions.filter((a) => a.userId !== userId);
    this.data.notifications = this.data.notifications.filter((n) => n.userId !== userId);
    if (deleteProfile) {
      this.data.connectors = this.data.connectors.filter((c) => c.userId !== userId);
      this.data.users = this.data.users.filter((u) => u.id !== userId);
      this.data.accounts = this.data.accounts.filter((a) => a.userId !== userId);
    }
    this.save();
  }

  // --- SCOPED GETTERS & MUTATORS ---
  public getCommitments(userId: string): Commitment[] {
    return this.data.commitments
      .filter((c) => c.userId === userId)
      .sort((a, b) => b.riskScore - a.riskScore);
  }

  public getCommitmentById(userId: string, id: string): Commitment | undefined {
    return this.data.commitments.find((c) => c.userId === userId && c.id === id);
  }

  public addCommitment(c: Commitment): void {
    this.data.commitments.unshift(c);
    this.recalculateUserRisks(c.userId);
  }

  public deleteCommitment(userId: string, id: string): boolean {
    const before = this.data.commitments.length;
    this.data.commitments = this.data.commitments.filter((c) => !(c.userId === userId && c.id === id));
    if (this.data.commitments.length === before) return false;
    this.data.dependencies = this.data.dependencies.filter(
      (d) =>
        !(
          d.userId === userId &&
          (d.sourceNodeId === `commitment:${id}` || d.targetNodeId === `commitment:${id}`)
        ),
    );
    this.data.evidence = this.data.evidence.map((e) =>
      e.userId === userId && e.commitmentId === id ? {...e, commitmentId: null} : e,
    );
    this.save();
    return true;
  }

  public getEvidence(userId: string): EvidenceItem[] {
    return this.data.evidence
      .filter((e) => e.userId === userId)
      .sort((a, b) => b.capturedAt.localeCompare(a.capturedAt));
  }

  public getEvidenceById(userId: string, id: string): EvidenceItem | undefined {
    return this.data.evidence.find((e) => e.userId === userId && e.id === id);
  }

  /**
   * Stores uploaded evidence metadata in the DB while offloading binary media
   * into AES-256-GCM encrypted files under .data/evidence-blobs/<userId>/.
   */
  public addEvidence(ev: EvidenceItem): EvidenceItem {
    const sanitized: EvidenceItem = {...ev};

    if (sanitized.dataUrl && sanitized.dataUrl.startsWith('data:')) {
      const stored = writeEncryptedEvidenceBlob(
        sanitized.userId,
        sanitized.dataUrl,
        sanitized.mimeType || 'application/octet-stream',
      );
      sanitized.blobId = stored.blobId;
      sanitized.mimeType = stored.mimeType;
      sanitized.byteLength = stored.byteLength;
      sanitized.hasMedia = true;
      sanitized.dataUrl = null; // Never store raw binary data URLs inside pact-db.json
    } else {
      sanitized.hasMedia = Boolean(sanitized.blobId);
      sanitized.dataUrl = null;
    }

    this.data.evidence.unshift(sanitized);
    if (sanitized.commitmentId) {
      this.recalculateUserRisks(sanitized.userId);
    } else {
      this.save();
    }
    return sanitized;
  }

  public deleteEvidence(userId: string, id: string): boolean {
    const target = this.data.evidence.find((e) => e.userId === userId && e.id === id);
    if (!target) return false;
    if (target.blobId) {
      deleteEncryptedEvidenceBlob(userId, target.blobId);
    }
    this.data.evidence = this.data.evidence.filter((e) => !(e.userId === userId && e.id === id));
    this.recalculateUserRisks(userId);
    return true;
  }

  public linkEvidence(userId: string, evidenceId: string, commitmentId: string | null): EvidenceItem | null {
    const item = this.data.evidence.find((e) => e.userId === userId && e.id === evidenceId);
    if (!item) return null;
    if (commitmentId && !this.getCommitmentById(userId, commitmentId)) {
      return null;
    }
    item.commitmentId = commitmentId;
    this.recalculateUserRisks(userId);
    return item;
  }

  public getCustomNodes(userId: string): CustomGraphNode[] {
    return this.data.customNodes.filter((n) => n.userId === userId);
  }

  public addCustomNode(node: CustomGraphNode): void {
    this.data.customNodes.push(node);
    this.save();
  }

  public getDependencies(userId: string): DependencyEdge[] {
    return this.data.dependencies.filter((d) => d.userId === userId);
  }

  public addDependency(edge: DependencyEdge): void {
    this.data.dependencies.push(edge);
    this.recalculateUserRisks(edge.userId);
  }

  public deleteDependency(userId: string, id: string): boolean {
    const before = this.data.dependencies.length;
    this.data.dependencies = this.data.dependencies.filter((d) => !(d.userId === userId && d.id === id));
    if (this.data.dependencies.length === before) return false;
    this.recalculateUserRisks(userId);
    return true;
  }

  public getEvents(userId: string, commitmentId?: string): AuditEvent[] {
    return this.data.events
      .filter((e) => e.userId === userId && (!commitmentId || e.commitmentId === commitmentId))
      .sort((a, b) => b.timestamp.localeCompare(a.timestamp));
  }

  public addEvent(ev: AuditEvent): void {
    this.data.events.unshift(ev);
    this.save();
  }

  public getConnectors(userId: string): ConnectorRecord[] {
    this.ensureUser(userId, userId.startsWith('guest_'));
    return this.data.connectors.filter((c) => c.userId === userId);
  }

  public getActions(userId: string): ActionDraft[] {
    return this.data.actions
      .filter((a) => a.userId === userId)
      .sort((a, b) => b.createdAt.localeCompare(a.createdAt));
  }

  public addAction(action: ActionDraft): void {
    this.data.actions.unshift(action);
    this.save();
  }

  public getActionById(userId: string, id: string): ActionDraft | undefined {
    return this.data.actions.find((a) => a.userId === userId && a.id === id);
  }

  public getNotifications(userId: string): AppNotification[] {
    return this.data.notifications
      .filter((n) => n.userId === userId)
      .sort((a, b) => b.createdAt.localeCompare(a.createdAt));
  }

  public addNotification(n: AppNotification): void {
    this.data.notifications.unshift(n);
    this.save();
  }

  public markNotificationRead(userId: string, id: string, readStatus: boolean): AppNotification | null {
    const item = this.data.notifications.find((n) => n.userId === userId && n.id === id);
    if (!item) return null;
    item.readStatus = readStatus;
    this.save();
    return item;
  }

  public getEvaluations(): EvaluationRunRecord[] {
    return this.data.evaluations.slice(0, 20);
  }

  public addEvaluation(run: EvaluationRunRecord): void {
    this.data.evaluations.unshift(run);
    this.save();
  }

  public exportUserBundle(userId: string) {
    return {
      exportedAt: new Date().toISOString(),
      profile: this.getUser(userId) ?? null,
      commitments: this.getCommitments(userId),
      evidence: this.getEvidence(userId).map((e) => ({
        ...e,
        dataUrl: null,
        mediaStoredEncrypted: Boolean(e.blobId),
      })),
      dependencies: this.getDependencies(userId),
      customNodes: this.getCustomNodes(userId),
      events: this.getEvents(userId),
      actions: this.getActions(userId),
      connectors: this.getConnectors(userId),
      notifications: this.getNotifications(userId),
    };
  }
}

export const store = new PactStore();
