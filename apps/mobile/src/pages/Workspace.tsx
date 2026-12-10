import React from "react";
import { ActivityIndicator, Pressable, RefreshControl, ScrollView, StyleSheet, Text, View, useWindowDimensions } from "react-native";
import { useSafeAreaInsets } from "react-native-safe-area-context";
import { Action, Avatar, Chip, ErrorBox, Field, Icon, IconButton, Search, Sheet, c, s } from "../components/ui";
import { KanbanBoard } from "../components/KanbanBoard";
import { PeopleFilter } from "../components/PeopleFilter";
import { ProfileContact } from "../components/ProfileContact";
import { Logo } from "../components/Logo";
import { Login } from "./Login";
import { useWorkspace } from "../hooks/useWorkspace";
import { boardPeople, filterByOwners, filterTasks } from "../models/board-model";
import type { Filter } from "../models/types";
import { tabs } from "../models/navigation";
import { Inbox } from "./Inbox";
import { MyWork } from "./MyWork";
import { Overview } from "./Overview";
import { ProjectDetail } from "./ProjectDetail";
import { Projects } from "./Projects";
import { Teams } from "./Teams";
import { CreateSheet } from "./sheets/CreateSheet";
import { PreferencesSheet } from "./sheets/PreferencesSheet";
import { ProjectSheet } from "./sheets/ProjectSheet";
import { TaskSheet } from "./sheets/TaskSheet";

const tabIcons = {
  Overview: "grid-outline",
  "My work": "checkmark-circle-outline",
  Projects: "briefcase-outline",
  Teams: "git-network-outline",
  Inbox: "file-tray-outline",
} as const;

export function Workspace() {
  const insets = useSafeAreaInsets();
  const { width } = useWindowDimensions();
  const wide = width >= 900;
  const {
    token, booting, workspace, notices, tab, projectId, setProjectId, taskId, setTaskId, projectFilter, taskFilter, snapshotFilter, setSnapshotFilter, snapshotQuery, setSnapshotQuery, snapshotPeople, setSnapshotPeople, editProject, setEditProject, create, setCreate, createPhase, preferences, setPreferences, account, setAccount, teamFocus, setTeamFocus, loading, offline, error, notice, setNotice, scroll, clearSession, api, refresh, moveTask, showAddDelegate, setShowAddDelegate, delegateBusy, delegateIdentity, setDelegateIdentity, delegateError, accessIdentity, setAccessIdentity, reportingEmail, setReportingEmail, reportingError, reportingBusy, changeReporting, requestAccess, respondAccess, cancelAccess, addDelegate, respondDelegate, removeDelegate, cancelDelegateRequest, openCreate, impersonateBusy, startImpersonate, stopImpersonate, navigate, openProject, updateProjectFilter, updateTaskFilter, openNotice, signIn, signOut, changeProjectPhase, notificationsGranted,
  } = useWorkspace();
  if (booting)
    return (
      <View style={styles.center}>
        <ActivityIndicator color={c.green} />
        <Text style={s.muted}>Opening Orbit...</Text>
      </View>
    );
  if (!token)
    return (
      <Login
        notice={notice}
        onLogin={signIn}
      />
    );
  if (!workspace)
    return (
      <View style={[styles.center, { padding: 28 }]}>
        <Logo />
        <Text style={s.body}>
          {error ? "Your workspace could not be loaded." : "Bringing your work into focus..."}
        </Text>
        {error ? (
          <ErrorBox
            message={error}
            retry={() => {
              void refresh();
            }}
          />
        ) : (
          <ActivityIndicator color={c.green} />
        )}
        <Action
          secondary
          onPress={() => {
            void clearSession("");
          }}
        >
          Back to sign in
        </Action>
      </View>
    );
  const unread = notices.filter((n) => !n.read_at).length;
  const selectedProject = workspace.projects.find((p) => p.id === projectId);
  const nav = (desktop: boolean) => (
    <View
      accessibilityRole="tablist"
      style={desktop ? { gap: 8 } : { flexDirection: "row", flex: 1 }}
    >
      {tabs.map((t) => (
        <Pressable
          key={t}
          accessibilityRole="tab"
          accessibilityState={{ selected: tab === t }}
          aria-selected={tab === t}
          accessibilityLabel={`${t}${t === "Inbox" && unread ? `, ${unread} unread groups` : ""}`}
          onPress={() => navigate(t)}
          style={({ pressed }) =>
            desktop
              ? [
                  s.row,
                  {
                    minHeight: 50,
                    borderRadius: 11,
                    paddingHorizontal: 16,
                    backgroundColor: tab === t ? c.mint : pressed ? "#EFF3F1" : "transparent",
                    gap: 13,
                  },
                ]
              : {
                  flex: 1,
                  minHeight: 66,
                  justifyContent: "center",
                  alignItems: "center",
                  gap: 6,
                  borderTopWidth: 3,
                  borderTopColor: tab === t ? c.green : "transparent",
                  backgroundColor: pressed ? c.mint : c.white,
                }
          }
        >
          <View>
            <Icon
              name={tabIcons[t]}
              color={tab === t ? c.green : c.muted}
              size={desktop ? 20 : 22}
            />
            {t === "Inbox" && unread > 0 && (
              <View
                style={{
                  position: "absolute",
                  right: -6,
                  top: -4,
                  width: 8,
                  height: 8,
                  borderRadius: 5,
                  backgroundColor: c.blue,
                  borderWidth: 1,
                  borderColor: c.white,
                }}
              />
            )}
          </View>
          <Text
            style={{
              fontSize: desktop ? 14 : 11,
              fontWeight: tab === t ? "700" : "500",
              color: tab === t ? c.green : c.muted,
            }}
          >
            {t}
          </Text>
          {desktop && t === "Inbox" && unread > 0 && (
            <Text
              style={{
                marginLeft: "auto",
                color: c.green,
                backgroundColor: "#DCEBE2",
                paddingHorizontal: 7,
                borderRadius: 5,
                fontSize: 11,
              }}
            >
              {unread}
            </Text>
          )}
        </Pressable>
      ))}
    </View>
  );
  return (
    <View style={{ flex: 1, backgroundColor: c.bg, paddingTop: insets.top, flexDirection: "row" }}>
      {wide && (
        <View
          style={{
            width: 230,
            backgroundColor: c.white,
            borderRightWidth: 1,
            borderColor: c.line,
            padding: 22,
            paddingBottom: Math.max(insets.bottom, 24),
            gap: 40,
          }}
        >
          <Logo small />
          <View style={{ gap: 8 }}>
            <Text
              style={{
                fontSize: 10,
                fontWeight: "700",
                color: c.muted,
                letterSpacing: 1.8,
                marginLeft: 16,
                marginBottom: 8,
              }}
            >
              WORKSPACE
            </Text>
            {nav(true)}
          </View>
          <Action onPress={() => openCreate()}>+ Create work</Action>
          <View style={{ flex: 1 }} />
          <View style={{ borderTopWidth: 1, borderColor: c.line, paddingTop: 20, gap: 14 }}>
            <View style={s.row}>
              <View
                style={{
                  width: 30,
                  height: 30,
                  backgroundColor: c.mint,
                  borderRadius: 9,
                  alignItems: "center",
                  justifyContent: "center",
                }}
              >
                <Icon name="business-outline" size={17} color={c.green} />
              </View>
              <View>
                <Text style={s.label}>Orbit</Text>
                <Text style={{ fontSize: 11, color: c.muted }}>A little more focus.</Text>
              </View>
            </View>
            <Text style={{ fontSize: 10, color: c.muted, letterSpacing: 1.4 }}>
              ORBIT / MADE FOR CLARITY
            </Text>
          </View>
        </View>
      )}
      <View style={{ flex: 1, minWidth: 0 }}>
        <View
          style={[
            s.between,
            {
              paddingHorizontal: wide ? 34 : 24,
              paddingVertical: 13,
              backgroundColor: c.white,
              borderBottomWidth: 1,
              borderColor: c.line,
            },
          ]}
        >
          {wide ? (
            <View style={s.row}>
              <Text style={s.muted}>Workspace</Text>
              <Icon name="chevron-forward" size={13} />
              <Text style={s.label}>{projectId ? "Project details" : tab}</Text>
            </View>
          ) : (
            <Logo small />
          )}
          <Pressable
            accessibilityRole="button"
            accessibilityLabel={`Account and sign out${workspace.delegation.incomingRequests.length + workspace.delegation.incomingAccessRequests.length + workspace.reporting.incomingRequests.length ? `, ${workspace.delegation.incomingRequests.length + workspace.delegation.incomingAccessRequests.length + workspace.reporting.incomingRequests.length} pending requests` : ""}`}
            onPress={() => { setAccount(true); void refresh(); }}
            style={[
              s.row,
              {
                minHeight: 48,
                borderWidth: 1,
                borderColor: c.line,
                borderRadius: 25,
                paddingLeft: 7,
                paddingRight: 13,
                gap: 8,
              },
            ]}
          >
            <Avatar name={workspace.user.name} size={28} />
            <Text style={[s.label, { fontSize: 12 }]}>Orbit user</Text>
            {workspace.delegation.incomingRequests.length + workspace.delegation.incomingAccessRequests.length + workspace.reporting.incomingRequests.length > 0 && (
              <Text style={[s.label, { color: c.purple }]}>{workspace.delegation.incomingRequests.length + workspace.delegation.incomingAccessRequests.length + workspace.reporting.incomingRequests.length}</Text>
            )}
            {workspace.impersonating && <Icon name="eye-outline" size={14} color={c.purple} />}
            <Icon name="chevron-down" size={13} />
          </Pressable>
        </View>
        {workspace.impersonating && (
          <View
            accessibilityRole="alert"
            style={[
              s.between,
              { backgroundColor: c.purpleBg, paddingHorizontal: 22, paddingVertical: 12, gap: 10 },
            ]}
          >
            <View style={[s.row, { flex: 1, flexWrap: "wrap" }]}>
              <Icon name="eye-outline" size={16} color={c.purple} />
              <Text style={{ color: c.purple, fontSize: 13, flex: 1 }}>
                Viewing {workspace.user.name}'s workspace as {workspace.actualUser.name}'s delegate.
              </Text>
            </View>
            <Pressable
              accessibilityRole="button"
              disabled={impersonateBusy}
              onPress={() => {
                void stopImpersonate();
              }}
              style={{ minHeight: 44, justifyContent: "center" }}
            >
              <Text style={{ color: c.purple, fontWeight: "700" }}>Stop</Text>
            </Pressable>
          </View>
        )}
        {offline && (
          <View
            accessibilityRole="alert"
            style={{
              backgroundColor: c.amberBg,
              paddingHorizontal: 22,
              paddingVertical: 12,
              gap: 5,
            }}
          >
            <Text style={{ color: c.amber, fontSize: 13, fontWeight: "600" }}>
              Connection unavailable / changes disabled
            </Text>
            <Text style={{ color: c.amber, fontSize: 12 }}>
              Showing last authorized data from {new Date(workspace.updatedAt).toLocaleTimeString()}
              . {error}
            </Text>
            <Pressable
              accessibilityRole="button"
              onPress={() => {
                void refresh();
              }}
              style={{ minHeight: 44, justifyContent: "center" }}
            >
              <Text style={{ color: c.amber, fontWeight: "700" }}>Retry connection</Text>
            </Pressable>
          </View>
        )}
        {!!notice && (
          <View
            accessibilityRole="alert"
            style={[s.between, { padding: 14, backgroundColor: c.amberBg }]}
          >
            <Text style={{ color: c.amber, flex: 1, fontSize: 13 }}>{notice}</Text>
            <IconButton name="close-outline" label="Dismiss notice" onPress={() => setNotice("")} />
          </View>
        )}
        <ScrollView
          ref={scroll}
          refreshControl={
            <RefreshControl
              refreshing={loading}
              onRefresh={() => {
                void refresh();
              }}
              tintColor={c.green}
            />
          }
          keyboardShouldPersistTaps="handled"
          contentContainerStyle={{
            padding: wide ? 34 : 24,
            paddingBottom: 36,
            alignItems: "center",
          }}
        >
          <View style={{ width: "100%", maxWidth: 1120 }}>
            {selectedProject ? (
              <ProjectDetail
                key={selectedProject.id}
                project={selectedProject}
                data={workspace}
                onBack={() => setProjectId(null)}
                onTask={setTaskId}
                onCreate={openCreate}
                onMove={moveTask}
                offline={offline}
                onRetry={refresh}
                onPhase={(phase) => changeProjectPhase(selectedProject.id, phase)}
                onEdit={() => setEditProject(true)}
              />
            ) : tab === "Overview" ? (
              <Overview
                data={workspace}
                onProjects={(f) => {
                  updateProjectFilter(f);
                  navigate("Projects");
                }}
                onTasks={(f) => {
                  setSnapshotFilter(f);
                  setSnapshotQuery("");
                  setSnapshotPeople([]);
                }}
                onTeam={(id) => {
                  setTeamFocus(id);
                  navigate("Teams");
                }}
                onProject={openProject}
              />
            ) : tab === "Projects" ? (
              <Projects
                data={workspace}
                filter={projectFilter}
                setFilter={updateProjectFilter}
                onProject={openProject}
                onCreate={() => openCreate()}
              />
            ) : tab === "Teams" ? (
              <Teams
                key={teamFocus ?? workspace.user.id}
                data={workspace}
                onTask={setTaskId}
                initialFocus={teamFocus}
                api={api}
                offline={offline}
                onSaved={refresh}
                onMove={moveTask}
              />
            ) : tab === "Inbox" ? (
              <Inbox
                data={workspace}
                notices={notices}
                onOpen={(n) => {
                  void openNotice(n);
                }}
                onPreferences={() => setPreferences(true)}
              />
            ) : (
              <MyWork
                data={workspace}
                onCreate={() => openCreate()}
                filter={taskFilter}
                setFilter={updateTaskFilter}
                onTask={setTaskId}
                onMove={moveTask}
                offline={offline}
                onRetry={refresh}
              />
            )}
            <View style={[s.row, { justifyContent: "center", marginTop: 32, gap: 6 }]}>
              <Icon name="sync-outline" size={12} />
              <Text style={{ fontSize: 11, color: c.muted }}>
                Updated{" "}
                {new Date(workspace.updatedAt).toLocaleTimeString([], {
                  hour: "2-digit",
                  minute: "2-digit",
                })}{" "}
                / Your reporting scope
              </Text>
            </View>
          </View>
        </ScrollView>
        {!wide && (
          <View
            style={{
              flexDirection: "row",
              paddingBottom: insets.bottom,
              backgroundColor: c.white,
              borderTopWidth: 1,
              borderColor: c.line,
            }}
          >
            {nav(false)}
          </View>
        )}
      </View>
      {taskId && (
        <TaskSheet
          key={taskId}
          taskId={taskId}
          workspace={workspace}
          api={api}
          offline={offline}
          onClose={() => setTaskId(null)}
          onSaved={refresh}
          onDeleted={async () => {
            setTaskId(null);
            await refresh();
            setNotice("Task deleted.");
          }}
        />
      )}
      {editProject && selectedProject && (
        <ProjectSheet
          key={selectedProject.id}
          project={selectedProject}
          taskCount={workspace.tasks.filter((t) => t.project_id === selectedProject.id).length}
          api={api}
          offline={offline}
          onClose={() => setEditProject(false)}
          onSaved={async () => {
            await refresh();
            setNotice("Project updated.");
          }}
          onDeleted={async () => {
            setEditProject(false);
            setProjectId(null);
            await refresh();
            setNotice("Project deleted.");
          }}
        />
      )}
      {snapshotFilter && !taskId && (
        <Sheet title="Tasks in focus" onClose={() => setSnapshotFilter(null)}>
          <Text style={s.muted}>
            Your reporting scope / Live task totals
          </Text>
          <Search
            value={snapshotQuery}
            onChange={setSnapshotQuery}
            placeholder="Find a task or owner"
          />
          <ScrollView
            horizontal
            showsHorizontalScrollIndicator={false}
            contentContainerStyle={{ gap: 8 }}
          >
            {(["All", "Done", "In progress", "Not started", "Blocked", "Overdue"] as Filter[]).map(
              (f) => (
                <Chip
                  key={f}
                  title={f}
                  active={snapshotFilter === f}
                  onPress={() => setSnapshotFilter(f)}
                />
              ),
            )}
          </ScrollView>
          <PeopleFilter
            entries={boardPeople(filterTasks(workspace.tasks, snapshotFilter, snapshotQuery), workspace.people)}
            selected={snapshotPeople}
            onChange={setSnapshotPeople}
            teams={workspace.teams}
            userId={workspace.user.id}
          />
          <KanbanBoard
            tasks={filterByOwners(
              filterTasks(workspace.tasks, snapshotFilter, snapshotQuery),
              snapshotPeople,
            )}
            onTask={setTaskId}
            onMove={moveTask}
            offline={offline}
            onRetry={refresh}
            focusPhase={
              snapshotFilter === "All" || snapshotFilter === "Overdue" ? undefined : snapshotFilter
            }
          />
        </Sheet>
      )}
      {create && (
        <CreateSheet
          workspace={workspace}
          initialProject={projectId}
          initialPhase={createPhase}
          api={api}
          offline={offline}
          onClose={() => setCreate(false)}
          onRetry={refresh}
          onSaved={async () => {
            await refresh();
            setNotice("Work created successfully.");
          }}
        />
      )}
      {preferences && (
        <PreferencesSheet
          workspace={workspace}
          api={api}
          offline={offline}
          onClose={() => setPreferences(false)}
          onSaved={refresh}
        />
      )}
      {account && (
        <Sheet title="Your workspace" onClose={() => setAccount(false)}>
          <View style={s.row}>
            <Avatar name={workspace.user.name} size={48} />
            <View style={{ flex: 1 }}>
              <Text style={s.h2}>{workspace.user.name}</Text>
              <Text style={s.muted}>{workspace.user.title}</Text>
            </View>
          </View>
          <Text style={s.body}>{workspace.user.email}</Text>
          <Text style={s.muted}>
            Orbit user
            {workspace.user.username ? ` / ${workspace.user.username}` : ""}
          </Text>
          {workspace.impersonating ? (
            workspace.user.phone ? <Text style={s.body}>{workspace.user.phone}</Text> : null
          ) : (
            <ProfileContact
              workspace={workspace}
              api={api}
              onSaved={refresh}
              notificationsGranted={notificationsGranted}
            />
          )}
          <View style={[s.row, { padding: 15, backgroundColor: c.mint, borderRadius: 12 }]}>
            <Icon name="shield-checkmark-outline" color={c.green} />
            <Text style={[s.muted, { flex: 1, color: c.green }]}>
              Your own assignments and reporting descendants. Other branches remain private.
            </Text>
          </View>
          {!workspace.impersonating && (
            <View style={{ gap: 10 }}>
              <Text style={s.label}>Reports to</Text>
              <Text style={s.muted}>Invite existing users by email. After they accept, they can see and manage work in your reporting scope. This does not grant impersonation access.</Text>
              <Field label="Manager's email" value={reportingEmail} onChange={setReportingEmail} placeholder="Enter an account email" />
              <Action secondary disabled={reportingBusy || !reportingEmail.trim()} onPress={() => { void changeReporting("/reporting/requests", "POST", { email: reportingEmail }); }}>Invite reporting manager</Action>
              {workspace.reporting.outgoingRequests.map((person) => (
                <View key={person.id} style={[s.row, { flexWrap: "wrap" }]}>
                  <Text style={[s.muted, { flex: 1 }]}>Awaiting acceptance: {person.name} ({person.email})</Text>
                  <Action secondary disabled={reportingBusy} onPress={() => { void changeReporting(`/reporting/requests/${person.id}`, "DELETE"); }}>Cancel</Action>
                </View>
              ))}
              {workspace.reporting.managers.map((person) => (
                <View key={person.id} style={[s.row, { flexWrap: "wrap" }]}>
                  <Text style={[s.muted, { flex: 1 }]}>Reports to: {person.name} ({person.email})</Text>
                  <Action secondary disabled={reportingBusy} onPress={() => { void changeReporting(`/reporting/links/${person.id}`, "DELETE"); }}>Remove</Action>
                </View>
              ))}
              {workspace.reporting.incomingRequests.map((person) => (
                <View key={person.id} style={[s.card, { gap: 8 }]}>
                  <Text style={s.label}>{person.name} ({person.email}) wants to report to you</Text>
                  <Text style={s.muted}>Accept to see and manage work in their reporting scope. You will not be able to impersonate them without separate permission.</Text>
                  <View style={s.row}>
                    <Action disabled={reportingBusy} onPress={() => { void changeReporting(`/reporting/requests/${person.id}`, "POST", { accept: true }); }}>Accept</Action>
                    <Action secondary disabled={reportingBusy} onPress={() => { void changeReporting(`/reporting/requests/${person.id}`, "POST", { accept: false }); }}>Decline</Action>
                  </View>
                </View>
              ))}
              {workspace.reporting.reports.map((person) => (
                <View key={person.id} style={[s.row, { flexWrap: "wrap" }]}>
                  <Text style={[s.muted, { flex: 1 }]}>Reports to you: {person.name} ({person.email})</Text>
                  <Action secondary disabled={reportingBusy} onPress={() => { void changeReporting(`/reporting/links/${person.id}`, "DELETE"); }}>Remove</Action>
                </View>
              ))}
              {!!reportingError && <ErrorBox message={reportingError} />}
            </View>
          )}
          {!workspace.impersonating && (
            <View style={{ gap: 10 }}>
              <Text style={s.label}>View another user's tree</Text>
              <Text style={s.muted}>Request access by username or email. Once approved, select View to see their tree and workspace.</Text>
              <Field label="User's email or username" value={accessIdentity} onChange={setAccessIdentity} placeholder="Enter an account email or username" />
              <Action secondary disabled={delegateBusy || !accessIdentity.trim()} onPress={() => { void requestAccess(); }}>Request access</Action>
              {workspace.delegation.outgoingAccessRequests.map((person) => (
                <View key={person.id} style={[s.row, { flexWrap: "wrap" }]}>
                  <Text style={[s.muted, { flex: 1 }]}>Awaiting approval: {person.name} ({person.email})</Text>
                  <Action secondary disabled={delegateBusy} onPress={() => { void cancelAccess(person.id); }}>Cancel</Action>
                </View>
              ))}
              {workspace.delegation.delegatedToMe.map((person) => (
                <View key={person.id} style={[s.card, s.row]}>
                  <Avatar name={person.name} size={32} />
                  <View style={{ flex: 1 }}>
                    <Text style={s.label}>{person.name}</Text>
                    <Text style={[s.muted, { fontSize: 12 }]}>{person.email}</Text>
                  </View>
                  <Action
                    secondary
                    disabled={impersonateBusy}
                    onPress={() => {
                      void startImpersonate(person.id);
                    }}
                  >
                    View
                  </Action>
                </View>
              ))}
            </View>
          )}
          {!workspace.impersonating && (
            <View style={{ gap: 10 }}>
              {workspace.delegation.incomingAccessRequests.length > 0 && (
                <View style={{ gap: 10 }}>
                  <Text style={s.label}>Requests to view your workspace</Text>
                  {workspace.delegation.incomingAccessRequests.map((person) => (
                    <View key={person.id} style={[s.card, { gap: 8 }]}>
                      <Text style={s.label}>{person.name} ({person.email})</Text>
                      <Text style={s.muted}>Accept to allow this person to view and act in your workspace, including your reporting tree.</Text>
                      <View style={s.row}>
                        <Action disabled={delegateBusy} onPress={() => { void respondAccess(person.id, true); }}>Accept</Action>
                        <Action secondary disabled={delegateBusy} onPress={() => { void respondAccess(person.id, false); }}>Decline</Action>
                      </View>
                    </View>
                  ))}
                </View>
              )}
              {workspace.delegation.incomingRequests.length > 0 && (
                <View style={{ gap: 10 }}>
                  <Text style={s.label}>Requests to view another workspace</Text>
                  {workspace.delegation.incomingRequests.map((person) => (
                    <View key={person.id} style={[s.card, { gap: 8 }]}>
                      <Text style={s.label}>{person.name} ({person.email})</Text>
                      <Text style={s.muted}>Accept to view and act in their workspace on their behalf.</Text>
                      <View style={s.row}>
                        <Action disabled={delegateBusy} onPress={() => { void respondDelegate(person.id, true); }}>Accept</Action>
                        <Action secondary disabled={delegateBusy} onPress={() => { void respondDelegate(person.id, false); }}>Decline</Action>
                      </View>
                    </View>
                  ))}
                </View>
              )}
              <Text style={s.label}>People who can view your workspace for you</Text>
              <Text style={[s.muted, { fontSize: 12 }]}>
                Useful when you're too busy to check in, e.g. an assistant reviewing tasks on your
                behalf. They see and can act on exactly what you can see.
              </Text>
              {workspace.delegation.myDelegates.map((person) => (
                <View key={person.id} style={[s.card, s.row]}>
                  <Avatar name={person.name} size={32} />
                  <View style={{ flex: 1 }}>
                    <Text style={s.label}>{person.name}</Text>
                    <Text style={[s.muted, { fontSize: 12 }]}>{person.email}</Text>
                  </View>
                  <IconButton
                    name="close-outline"
                    label={`Remove ${person.name}'s delegate access`}
                    onPress={() => {
                      void removeDelegate(person.id);
                    }}
                  />
                </View>
              ))}
              {!workspace.delegation.myDelegates.length && (
                <Text style={[s.muted, { fontSize: 12 }]}>No one has delegate access yet.</Text>
              )}
              {workspace.delegation.outgoingRequests.map((person) => (
                <View key={person.id} style={[s.row, { flexWrap: "wrap" }]}>
                  <Text style={[s.muted, { flex: 1 }]}>Awaiting acceptance: {person.name} ({person.email})</Text>
                  <Action secondary disabled={delegateBusy} onPress={() => { void cancelDelegateRequest(person.id); }}>Cancel</Action>
                </View>
              ))}
              {!!delegateError && <ErrorBox message={delegateError} />}
              {!showAddDelegate ? (
                <Action secondary onPress={() => setShowAddDelegate(true)}>
                  Add someone
                </Action>
              ) : (
                <View style={{ gap: 8 }}>
                  <Field label="Email or username" value={delegateIdentity} onChange={setDelegateIdentity} placeholder="Enter an account email or username" />
                  <Action disabled={delegateBusy || !delegateIdentity.trim()} onPress={() => { void addDelegate(); }}>Send request</Action>
                  <Action secondary onPress={() => setShowAddDelegate(false)}>
                    Close
                  </Action>
                </View>
              )}
            </View>
          )}
          <Action
            secondary
            onPress={() => {
              setAccount(false);
              setPreferences(true);
            }}
          >
            Notification preferences
          </Action>
          <Action
            onPress={() => { void signOut(); }}
          >
            {workspace.impersonating ? "Stop viewing on behalf" : "Sign out"}
          </Action>
        </Sheet>
      )}
    </View>
  );
}

const styles = StyleSheet.create({
  center: {
    flex: 1,
    backgroundColor: c.bg,
    justifyContent: "center",
    alignItems: "center",
    gap: 20,
  },
});
