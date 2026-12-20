import React, { useEffect, useState } from "react";
import type {
  AgeGroupOption,
  AuthSessionInfo,
  AuthUser,
  GenderOption,
  UserBlog,
} from "../../types/mvp";
import {
  ApiError,
  fetchAuthSessions,
  formatUtcToKst,
  revokeAuthSession,
  updateMyBlogs,
  updateMyProfile,
} from "../../utils/api";
import { ArrowDown, ArrowUp, Plus, ShieldCheck, Trash2 } from "lucide-react";

interface ProfilePageProps {
  user: AuthUser | null;
  blogs: UserBlog[];
  currentSession: AuthSessionInfo | null;
  onProfileUpdated: (user: AuthUser) => void;
  onBlogsUpdated: (blogs: UserBlog[]) => void;
  onGoLogin: () => void;
  onLogoutCurrent: () => Promise<void>;
  onLogoutAll: () => Promise<void>;
  onSessionRevokedCurrent: () => void;
  onBackToRecords: () => void;
  onOpenAnalytics?: () => void;
}

const GENDER_OPTIONS: Array<{ value: "" | GenderOption; label: string }> = [
  { value: "", label: "입력 안 함 (비공개)" },
  { value: "male", label: "남성" },
  { value: "female", label: "여성" },
  { value: "other", label: "기타" },
  { value: "prefer_not_to_say", label: "밝히고 싶지 않음" },
];

const AGE_GROUP_OPTIONS: Array<{ value: "" | AgeGroupOption; label: string }> = [
  { value: "", label: "입력 안 함 (비공개)" },
  { value: "10s", label: "10대" },
  { value: "20s", label: "20대" },
  { value: "30s", label: "30대" },
  { value: "40s", label: "40대" },
  { value: "50s", label: "50대" },
  { value: "60s_plus", label: "60대 이상" },
];

function isValidHttpUrl(raw: string): boolean {
  try {
    const u = new URL(raw.trim());
    return u.protocol === "https:" || u.protocol === "http:";
  } catch {
    return false;
  }
}

export const ProfilePage: React.FC<ProfilePageProps> = ({
  user,
  blogs,
  currentSession,
  onProfileUpdated,
  onBlogsUpdated,
  onGoLogin,
  onLogoutCurrent,
  onLogoutAll,
  onSessionRevokedCurrent,
  onBackToRecords,
  onOpenAnalytics,
}) => {
  const [nickname, setNickname] = useState(user?.nickname || "");
  const [gender, setGender] = useState<"" | GenderOption>(user?.gender || "");
  const [ageGroup, setAgeGroup] = useState<"" | AgeGroupOption>(user?.ageGroup || "");
  const [contactEmail, setContactEmail] = useState(user?.contactEmail || "");
  const [savingProfile, setSavingProfile] = useState(false);
  const [profileMsg, setProfileMsg] = useState<{ type: "ok" | "err"; text: string } | null>(null);

  const [blogDrafts, setBlogDrafts] = useState<UserBlog[]>(blogs);
  const [savingBlogs, setSavingBlogs] = useState(false);
  const [blogMsg, setBlogMsg] = useState<{ type: "ok" | "err"; text: string } | null>(null);

  const [sessions, setSessions] = useState<AuthSessionInfo[]>([]);
  const [loadingSessions, setLoadingSessions] = useState(false);
  const [sessionsError, setSessionsError] = useState<string | null>(null);
  const [revokingSid, setRevokingSid] = useState<string | null>(null);
  const [loggingOutAll, setLoggingOutAll] = useState(false);

  useEffect(() => {
    setNickname(user?.nickname || "");
    setGender(user?.gender || "");
    setAgeGroup(user?.ageGroup || "");
    setContactEmail(user?.contactEmail || "");
  }, [user]);

  useEffect(() => {
    setBlogDrafts(blogs);
  }, [blogs]);

  const loadSessions = async (signal?: AbortSignal) => {
    if (!user) return;
    setLoadingSessions(true);
    setSessionsError(null);
    try {
      const res = await fetchAuthSessions(signal);
      setSessions(res.items);
    } catch (err) {
      if ((err as Error).name === "AbortError") return;
      setSessionsError(err instanceof Error ? err.message : "활성 세션 목록을 불러오지 못했습니다.");
      if (currentSession) {
        setSessions([currentSession]);
      }
    } finally {
      setLoadingSessions(false);
    }
  };

  useEffect(() => {
    if (!user) return;
    const controller = new AbortController();
    loadSessions(controller.signal);
    return () => controller.abort();
  }, [user?.id]);

  if (!user) {
    return (
      <div className="min-h-[calc(100vh-56px)] flex items-center justify-center px-4 py-10 pb-24 md:pb-10">
        <div className="w-full max-w-md p-6 rounded-2xl bg-[#0f1826] border border-white/[0.08] text-center space-y-4">
          <h1 className="text-xl font-bold text-white">내 프로필 · 세션</h1>
          <p className="text-xs md:text-sm text-slate-400">
            프로필 정보, 블로그 링크, 활성 기기 관리는 Google 로그인 후 이용할 수 있습니다.
          </p>
          <button
            type="button"
            onClick={onGoLogin}
            className="w-full py-3 rounded-xl bg-[#62d9f7] hover:bg-[#7be2fb] text-[#07131e] text-sm font-bold transition cursor-pointer"
          >
            Google로 로그인하기
          </button>
        </div>
      </div>
    );
  }

  const handleSaveProfile = async (e: React.FormEvent) => {
    e.preventDefault();
    if (savingProfile) return;
    const trimmedNickname = nickname.trim();
    if (!trimmedNickname) {
      setProfileMsg({ type: "err", text: "닉네임은 비워둘 수 없습니다." });
      return;
    }

    setSavingProfile(true);
    setProfileMsg(null);
    try {
      const res = await updateMyProfile({
        nickname: trimmedNickname,
        gender: gender === "" ? null : gender,
        ageGroup: ageGroup === "" ? null : ageGroup,
        contactEmail: contactEmail.trim() === "" ? null : contactEmail.trim(),
      });
      if (res.user) {
        onProfileUpdated(res.user);
      }
      setProfileMsg({ type: "ok", text: "프로필이 저장되었습니다." });
    } catch (err) {
      setProfileMsg({
        type: "err",
        text: err instanceof Error ? err.message : "프로필 저장 중 오류가 발생했습니다.",
      });
    } finally {
      setSavingProfile(false);
    }
  };

  const handleAddBlog = () => {
    if (blogDrafts.length >= 10) return;
    setBlogDrafts((prev) => [
      ...prev,
      {
        label: "",
        url: "https://",
        isPublic: true,
        sortOrder: prev.length,
      },
    ]);
  };

  const handleUpdateBlog = (idx: number, patch: Partial<UserBlog>) => {
    setBlogDrafts((prev) => prev.map((item, i) => (i === idx ? { ...item, ...patch } : item)));
  };

  const handleMoveBlog = (idx: number, dir: -1 | 1) => {
    const target = idx + dir;
    if (target < 0 || target >= blogDrafts.length) return;
    setBlogDrafts((prev) => {
      const next = [...prev];
      const [moved] = next.splice(idx, 1);
      next.splice(target, 0, moved);
      return next.map((b, i) => ({ ...b, sortOrder: i }));
    });
  };

  const handleRemoveBlog = (idx: number) => {
    setBlogDrafts((prev) =>
      prev.filter((_, i) => i !== idx).map((b, i) => ({ ...b, sortOrder: i }))
    );
  };

  const handleSaveBlogs = async () => {
    if (savingBlogs) return;
    for (let i = 0; i < blogDrafts.length; i += 1) {
      const b = blogDrafts[i];
      if (!b.label.trim()) {
        setBlogMsg({ type: "err", text: `${i + 1}번째 블로그의 이름(라벨)을 입력해 주세요.` });
        return;
      }
      if (!isValidHttpUrl(b.url)) {
        setBlogMsg({
          type: "err",
          text: `${i + 1}번째 블로그 주소는 https:// 또는 http://로 시작하는 올바른 URL이어야 합니다.`,
        });
        return;
      }
    }

    setSavingBlogs(true);
    setBlogMsg(null);
    try {
      const normalized = blogDrafts.map((b, idx) => ({
        ...(b.id ? { id: b.id } : {}),
        label: b.label.trim(),
        url: b.url.trim(),
        isPublic: Boolean(b.isPublic),
        sortOrder: idx,
      }));
      const res = await updateMyBlogs(normalized);
      const saved = Array.isArray(res.blogs) ? res.blogs : normalized;
      setBlogDrafts(saved);
      onBlogsUpdated(saved);
      setBlogMsg({ type: "ok", text: "블로그 목록이 저장되었습니다." });
    } catch (err) {
      setBlogMsg({
        type: "err",
        text: err instanceof Error ? err.message : "블로그 저장 중 오류가 발생했습니다.",
      });
    } finally {
      setSavingBlogs(false);
    }
  };

  const handleRevokeSession = async (session: AuthSessionInfo) => {
    if (revokingSid) return;
    setRevokingSid(session.sid);
    setSessionsError(null);
    try {
      await revokeAuthSession(session.sid);
      if (session.isCurrent || currentSession?.sid === session.sid) {
        onSessionRevokedCurrent();
        return;
      }
      setSessions((prev) => prev.filter((s) => s.sid !== session.sid));
    } catch (err) {
      if (err instanceof ApiError && err.status === 401) {
        onSessionRevokedCurrent();
        return;
      }
      setSessionsError(err instanceof Error ? err.message : "세션 해제에 실패했습니다.");
    } finally {
      setRevokingSid(null);
    }
  };

  const handleLogoutAllClick = async () => {
    if (loggingOutAll) return;
    setLoggingOutAll(true);
    try {
      await onLogoutAll();
    } finally {
      setLoggingOutAll(false);
    }
  };

  return (
    <div className="w-full max-w-3xl mx-auto px-4 md:px-6 pt-5 md:pt-8 pb-24 md:pb-14 space-y-6">
      <div className="flex items-start justify-between gap-4">
        <div>
          <p className="text-xs font-semibold text-[#67d7f7]">계정 및 공개 설정</p>
          <h1 className="text-2xl md:text-3xl font-bold text-white tracking-tight mt-1">
            내 프로필 · 블로그 · 세션
          </h1>
        </div>
        <div className="flex flex-wrap items-center gap-2 shrink-0">
          {user.role === "ADMIN" && onOpenAnalytics && (
            <button
              type="button"
              onClick={onOpenAnalytics}
              className="px-3.5 py-2 rounded-xl bg-[#14253b] hover:bg-[#1b324e] text-xs font-semibold text-[#7be2fb] border border-[#67d7f7]/30 transition cursor-pointer"
            >
              로그 수집 모니터링 보기
            </button>
          )}
          <button
            type="button"
            onClick={onBackToRecords}
            className="px-3.5 py-2 rounded-xl bg-[#142033] hover:bg-[#1c2d47] text-xs font-semibold text-slate-200 border border-white/10 transition cursor-pointer"
          >
            내 기록으로
          </button>
        </div>
      </div>

      {/* 안내 배너 */}
      <div className="p-4 rounded-2xl bg-[#111c2d] border border-[#62d9f7]/25 flex items-start gap-3">
        <ShieldCheck className="w-5 h-5 text-[#67d7f7] shrink-0 mt-0.5" />
        <p className="text-xs text-slate-300 leading-relaxed">
          상세 프로필은 모두 <strong className="text-white">선택 입력</strong>입니다. 공개 후기에는{" "}
          <strong className="text-white">닉네임</strong>과{" "}
          <strong className="text-white">공개 설정된 블로그</strong>만 표시되며, 성별·연령대·연락용 이메일은 외부에 공개되지 않습니다.
        </p>
      </div>

      {/* 1. 선택 프로필 */}
      <section className="p-5 md:p-6 rounded-2xl bg-[#0f1826] border border-white/[0.08]">
        <h2 className="text-base font-bold text-white">프로필 정보</h2>
        <form onSubmit={handleSaveProfile} className="mt-4 space-y-4">
          <div>
            <label className="block text-xs font-medium text-slate-300 mb-1.5">
              닉네임 <span className="text-[#67d7f7]">(공개)</span>
            </label>
            <input
              type="text"
              maxLength={40}
              value={nickname}
              onChange={(e) => setNickname(e.target.value)}
              placeholder="별빛여행자"
              className="w-full px-3.5 py-2.5 rounded-xl bg-[#0b1320] text-sm text-white border border-white/10 focus:outline-none focus:border-[#62d9f7]"
            />
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
            <div>
              <label className="block text-xs font-medium text-slate-300 mb-1.5">
                성별 <span className="text-slate-500">(선택 · 비공개)</span>
              </label>
              <select
                value={gender}
                onChange={(e) => setGender(e.target.value as "" | GenderOption)}
                className="w-full px-3.5 py-2.5 rounded-xl bg-[#0b1320] text-sm text-white border border-white/10 focus:outline-none focus:border-[#62d9f7]"
              >
                {GENDER_OPTIONS.map((opt) => (
                  <option key={opt.value} value={opt.value} className="bg-[#0b1320]">
                    {opt.label}
                  </option>
                ))}
              </select>
            </div>

            <div>
              <label className="block text-xs font-medium text-slate-300 mb-1.5">
                연령대 <span className="text-slate-500">(선택 · 비공개)</span>
              </label>
              <select
                value={ageGroup}
                onChange={(e) => setAgeGroup(e.target.value as "" | AgeGroupOption)}
                className="w-full px-3.5 py-2.5 rounded-xl bg-[#0b1320] text-sm text-white border border-white/10 focus:outline-none focus:border-[#62d9f7]"
              >
                {AGE_GROUP_OPTIONS.map((opt) => (
                  <option key={opt.value} value={opt.value} className="bg-[#0b1320]">
                    {opt.label}
                  </option>
                ))}
              </select>
            </div>
          </div>

          <div>
            <label className="block text-xs font-medium text-slate-300 mb-1.5">
              연락용 이메일 <span className="text-slate-500">(선택 · 비공개)</span>
            </label>
            <input
              type="email"
              value={contactEmail}
              onChange={(e) => setContactEmail(e.target.value)}
              placeholder="선택 입력 (비워두면 삭제)"
              className="w-full px-3.5 py-2.5 rounded-xl bg-[#0b1320] text-sm text-white placeholder:text-slate-500 border border-white/10 focus:outline-none focus:border-[#62d9f7]"
            />
          </div>

          {profileMsg && (
            <p
              className={`text-xs ${
                profileMsg.type === "ok" ? "text-emerald-300" : "text-rose-300"
              }`}
            >
              {profileMsg.text}
            </p>
          )}

          <div className="flex justify-end">
            <button
              type="submit"
              disabled={savingProfile}
              className="px-5 py-2.5 rounded-xl bg-[#62d9f7] hover:bg-[#7be2fb] text-[#07131e] text-xs font-bold transition cursor-pointer disabled:opacity-50"
            >
              {savingProfile ? "저장 중..." : "프로필 저장"}
            </button>
          </div>
        </form>
      </section>

      {/* 2. 다중 블로그 관리 */}
      <section className="p-5 md:p-6 rounded-2xl bg-[#0f1826] border border-white/[0.08] space-y-4">
        <div className="flex items-center justify-between gap-2">
          <div>
            <h2 className="text-base font-bold text-white">내 블로그 · SNS 링크</h2>
            <p className="text-xs text-slate-400 mt-0.5">
              최대 10개까지 등록하면 후기 작성 시 원클릭으로 불러올 수 있어요.
            </p>
          </div>
          <button
            type="button"
            onClick={handleAddBlog}
            disabled={blogDrafts.length >= 10}
            className="inline-flex items-center gap-1 px-3 py-1.5 rounded-xl bg-[#152236] hover:bg-[#1c2e48] text-xs font-semibold text-[#7be2fb] border border-[#67d7f7]/30 transition cursor-pointer disabled:opacity-40 shrink-0"
          >
            <Plus className="w-3.5 h-3.5" />
            블로그 추가
          </button>
        </div>

        {blogDrafts.length === 0 ? (
          <div className="p-5 rounded-xl bg-[#0b1320] border border-dashed border-white/10 text-center text-xs text-slate-400">
            아직 등록된 블로그가 없습니다. &quot;블로그 추가&quot; 버튼을 눌러 네이버 블로그, 티스토리, 인스타그램 등을 추가해 보세요.
          </div>
        ) : (
          <div className="space-y-3">
            {blogDrafts.map((blog, idx) => (
              <div
                key={blog.id ?? `new-blog-${idx}`}
                className="p-3.5 rounded-xl bg-[#0b1320] border border-white/[0.08] space-y-2.5"
              >
                <div className="grid grid-cols-1 sm:grid-cols-[160px_1fr] gap-2.5">
                  <input
                    type="text"
                    maxLength={40}
                    value={blog.label}
                    onChange={(e) => handleUpdateBlog(idx, { label: e.target.value })}
                    placeholder="이름 (예: 네이버 블로그)"
                    className="px-3 py-2 rounded-lg bg-[#0f1826] text-xs text-white border border-white/10 focus:outline-none focus:border-[#62d9f7]"
                  />
                  <input
                    type="url"
                    value={blog.url}
                    onChange={(e) => handleUpdateBlog(idx, { url: e.target.value })}
                    placeholder="https://blog.naver.com/..."
                    className="px-3 py-2 rounded-lg bg-[#0f1826] text-xs text-white border border-white/10 focus:outline-none focus:border-[#62d9f7]"
                  />
                </div>

                <div className="flex items-center justify-between gap-2 pt-1">
                  <label className="inline-flex items-center gap-2 text-xs text-slate-300 cursor-pointer select-none">
                    <input
                      type="checkbox"
                      checked={blog.isPublic}
                      onChange={(e) => handleUpdateBlog(idx, { isPublic: e.target.checked })}
                      className="accent-[#62d9f7]"
                    />
                    후기 작성자 정보에 공개
                  </label>

                  <div className="flex items-center gap-1">
                    <button
                      type="button"
                      onClick={() => handleMoveBlog(idx, -1)}
                      disabled={idx === 0}
                      aria-label="위로 이동"
                      className="p-1.5 rounded-lg bg-[#142033] text-slate-300 hover:text-white disabled:opacity-30 cursor-pointer"
                    >
                      <ArrowUp className="w-3.5 h-3.5" />
                    </button>
                    <button
                      type="button"
                      onClick={() => handleMoveBlog(idx, 1)}
                      disabled={idx === blogDrafts.length - 1}
                      aria-label="아래로 이동"
                      className="p-1.5 rounded-lg bg-[#142033] text-slate-300 hover:text-white disabled:opacity-30 cursor-pointer"
                    >
                      <ArrowDown className="w-3.5 h-3.5" />
                    </button>
                    <button
                      type="button"
                      onClick={() => handleRemoveBlog(idx)}
                      aria-label="블로그 삭제"
                      className="p-1.5 rounded-lg bg-[#142033] text-slate-400 hover:text-rose-400 cursor-pointer"
                    >
                      <Trash2 className="w-3.5 h-3.5" />
                    </button>
                  </div>
                </div>
              </div>
            ))}
          </div>
        )}

        {blogMsg && (
          <p className={`text-xs ${blogMsg.type === "ok" ? "text-emerald-300" : "text-rose-300"}`}>
            {blogMsg.text}
          </p>
        )}

        <div className="flex justify-end">
          <button
            type="button"
            onClick={handleSaveBlogs}
            disabled={savingBlogs}
            className="px-5 py-2.5 rounded-xl bg-[#62d9f7] hover:bg-[#7be2fb] text-[#07131e] text-xs font-bold transition cursor-pointer disabled:opacity-50"
          >
            {savingBlogs ? "저장 중..." : "블로그 저장"}
          </button>
        </div>
      </section>

      {/* 3. 활성 기기 · 세션 관리 */}
      <section className="p-5 md:p-6 rounded-2xl bg-[#0f1826] border border-white/[0.08] space-y-4">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <div>
            <h2 className="text-base font-bold text-white">활성 기기 · 세션 관리</h2>
            <p className="text-xs text-slate-400 mt-0.5">
              로그인된 기기 목록을 확인하고 원격으로 로그아웃할 수 있습니다.
            </p>
          </div>
          <div className="flex items-center gap-2">
            <button
              type="button"
              onClick={onLogoutCurrent}
              className="px-3 py-1.5 rounded-lg bg-[#142033] hover:bg-[#1c2d47] text-xs font-semibold text-slate-200 border border-white/10 transition cursor-pointer"
            >
              현재 기기 로그아웃
            </button>
            <button
              type="button"
              onClick={handleLogoutAllClick}
              disabled={loggingOutAll}
              className="px-3 py-1.5 rounded-lg bg-rose-950/60 hover:bg-rose-900/70 text-xs font-semibold text-rose-200 border border-rose-500/35 transition cursor-pointer disabled:opacity-50"
            >
              {loggingOutAll ? "처리 중..." : "모든 기기에서 로그아웃"}
            </button>
          </div>
        </div>

        {sessionsError && <p className="text-xs text-rose-300">{sessionsError}</p>}

        {loadingSessions ? (
          <p className="text-xs text-slate-400">세션 목록을 불러오는 중...</p>
        ) : sessions.length === 0 ? (
          <p className="text-xs text-slate-400">활성 세션 정보가 없습니다.</p>
        ) : (
          <div className="space-y-2.5">
            {sessions.map((s) => {
              const isCurrent = Boolean(s.isCurrent || currentSession?.sid === s.sid);
              return (
                <div
                  key={s.sid}
                  className="p-3.5 rounded-xl bg-[#0b1320] border border-white/[0.08] flex flex-wrap items-center justify-between gap-3"
                >
                  <div className="space-y-1 min-w-0">
                    <div className="flex items-center gap-2">
                      <span className="text-xs font-semibold text-white truncate">
                        {s.deviceLabel || "웹 브라우저 세션"}
                      </span>
                      {isCurrent && (
                        <span className="px-2 py-0.5 rounded bg-[#16273d] text-[#7be2fb] text-[10px] font-semibold border border-[#67d7f7]/25">
                          이 기기
                        </span>
                      )}
                    </div>
                    <p className="text-[11px] text-slate-400">
                      최근 활동: {s.lastActiveAt ? formatUtcToKst(s.lastActiveAt) : "방금 전"}
                      {s.expiresAt ? ` · 만료: ${formatUtcToKst(s.expiresAt)}` : ""}
                    </p>
                  </div>

                  <button
                    type="button"
                    onClick={() => handleRevokeSession(s)}
                    disabled={revokingSid === s.sid}
                    className="px-3 py-1.5 rounded-lg bg-[#142033] hover:bg-rose-950/70 text-xs font-medium text-slate-300 hover:text-rose-200 border border-white/10 transition cursor-pointer disabled:opacity-50"
                  >
                    {revokingSid === s.sid ? "해제 중..." : isCurrent ? "로그아웃" : "세션 해제"}
                  </button>
                </div>
              );
            })}
          </div>
        )}
      </section>
    </div>
  );
};
