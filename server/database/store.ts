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

export interface PactDatabaseShape {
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

  public save(): void {
    try {
      if (!fs.existsSync(DATA_DIR)) {
        fs.mkdirSync(DATA_DIR, {recursive: true});
      }
      const tmp = `${DB_FILE}.tmp`;
      fs.writeFileSync(tmp, JSON.stringify(this.data, null, 2), 'utf-8');
      fs.renameSync(tmp, DB_FILE);
    } catch (err) {
      console.error('Failed to persist store:', err);
    }
  }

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
    const user = this.ensureUser(userId, userId.startsWith('guest-'));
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
      // Automatically derive OVERDUE when ACTIVE/AT_RISK deadline has passed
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
    const user = this.ensureUser(userId, userId.startsWith('guest-'));
    if (replaceExisting) {
      this.clearUserRecords(userId, false);
    } else {
      // Remove any prior demo records only so real user records are never mixed silently
      this.data.commitments = this.data.commitments.filter((c) => !(c.userId === userId && c.isDemo));
      this.data.evidence = this.data.evidence.filter((e) => !(e.userId === userId && e.isDemo));
      this.data.customNodes = this.data.customNodes.filter((n) => !(n.userId === userId && n.isDemo));
      this.data.dependencies = this.data.dependencies.filter((d) => !(d.userId === userId && d.isDemo));
    }

    const demo = generateDemoDataset(userId, user.preferences.timezone);
    // Prefix IDs per userId so isolated guest workspaces never collide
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
    }
    this.save();
  }

  // Scoped getters & mutators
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

  public addEvidence(ev: EvidenceItem): void {
    this.data.evidence.unshift(ev);
    if (ev.commitmentId) {
      this.recalculateUserRisks(ev.userId);
    } else {
      this.save();
    }
  }

  public deleteEvidence(userId: string, id: string): boolean {
    const target = this.data.evidence.find((e) => e.userId === userId && e.id === id);
    if (!target) return false;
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
    this.ensureUser(userId, userId.startsWith('guest-'));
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
      evidence: this.getEvidence(userId).map((e) => ({...e, dataUrl: e.dataUrl ? '[OMITTED_BINARY_PREVIEW]' : null})),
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
