import React, { useState, useEffect, useRef } from 'react';
import html2canvas from 'html2canvas';
import { supabase } from './supabaseClient';
import {
  generateReportWithAI,
  generatePortfolioWithAI,
  extractRulesFromTextWithAI,
} from './aiService';
import {
  Camera,
  Users,
  Sparkles,
  FolderHeart,
  Upload,
  Check,
  Copy,
  Printer,
  Plus,
  Trash2,
  Layers,
  Image as ImageIcon,
  CheckCircle2,
  X,
  BookOpen,
  Heart,
  Menu,
  FileText,
  Wand2,
  Lock,
  LogIn,
  LogOut,
  UserPlus,
  Undo2,
  GraduationCap,
  LayoutGrid,
  Send,
  Search,
  Album,
  CloudCheck,
  Download,
  UserCheck,
  FolderOpen,
} from 'lucide-react';

const getTodayStr = () => {
  const now = new Date();
  const y = now.getFullYear();
  const m = String(now.getMonth() + 1).padStart(2, '0');
  const d = String(now.getDate()).padStart(2, '0');
  return `${y}.${m}.${d}`;
};

const INITIAL_LEARNED_RULES = [
  {
    id: 'r1',
    category: '문체 및 어조',
    text: "학부모님께 신뢰감을 주는 부드럽고 정중한 '~했습니다', '~하는 모습을 보였습니다' 체 사용",
  },
  {
    id: 'r2',
    category: '내용 구성',
    text: '단순 활동 나열 대신 [아이의 구체적 행동 → 긍정적 감정 → 발달적 의미(사회성·탐구력)] 순서로 서술',
  },
  {
    id: 'r3',
    category: '마무리 인사',
    text: '가정에서 아이와 대화를 이어갈 수 있는 따뜻한 칭찬 및 연계 활동 제안으로 마무리',
  },
];

// 16x16 RGB 색상 지문을 추출하여 구도와 색감이 실제로 비슷한 연속 컷만 판별
const computeQuickImageSignature = (file) =>
  new Promise((resolve) => {
    const img = new Image();
    const url = URL.createObjectURL(file);
    img.onload = () => {
      try {
        const size = 16;
        const canvas = document.createElement('canvas');
        canvas.width = size;
        canvas.height = size;
        const ctx = canvas.getContext('2d');
        ctx.drawImage(img, 0, 0, size, size);
        const data = ctx.getImageData(0, 0, size, size).data;
        const vec = [];
        for (let i = 0; i < data.length; i += 4) {
          vec.push(data[i], data[i + 1], data[i + 2]);
        }
        URL.revokeObjectURL(url);
        resolve(vec);
      } catch {
        URL.revokeObjectURL(url);
        resolve(null);
      }
    };
    img.onerror = () => {
      URL.revokeObjectURL(url);
      resolve(null);
    };
    img.src = url;
  });

// 오차 기준을 18 이하로 엄격하게 제한하여 다른 장면이 섞이지 않도록 방지
const areSignaturesSimilar = (sigA, sigB) => {
  if (!sigA || !sigB || sigA.length !== sigB.length) return false;
  let diffSum = 0;
  for (let i = 0; i < sigA.length; i++) {
    diffSum += Math.abs(sigA[i] - sigB[i]);
  }
  const avgDiff = diffSum / sigA.length;
  return avgDiff < 18;
};

export default function App() {
  const [currentUser, setCurrentUser] = useState(null);
  const [showAuthModal, setShowAuthModal] = useState(false);
  const [authMode, setAuthMode] = useState('login');
  const [pendingTabAfterLogin, setPendingTabAfterLogin] = useState(null);

  const [authEmail, setAuthEmail] = useState('');
  const [authPassword, setAuthPassword] = useState('');
  const [authName, setAuthName] = useState('');
  const [authCenterName, setAuthCenterName] = useState('');
  const [authError, setAuthError] = useState('');
  const [isSubmittingAuth, setIsSubmittingAuth] = useState(false);

  const [activeTab, setActiveTab] = useState('photos');
  const [archiveSubTab, setArchiveSubTab] = useState('albums');

  const [isSidebarPinned, setIsSidebarPinned] = useState(false);
  const [isSidebarHovered, setIsSidebarHovered] = useState(false);
  const [isMobileDrawerOpen, setIsMobileDrawerOpen] = useState(false);
  const isSidebarExpanded = isSidebarPinned || isSidebarHovered;

  const [children, setChildren] = useState([]);
  const [photos, setPhotos] = useState([]);
  const [learnedRules, setLearnedRules] = useState(INITIAL_LEARNED_RULES);
  const [uploadedSampleFiles, setUploadedSampleFiles] = useState([]);

  const [savedAlbums, setSavedAlbums] = useState([]);
  const [savedReports, setSavedReports] = useState([]);
  const [savedPortfolios, setSavedPortfolios] = useState([]);

  const [undoStack, setUndoStack] = useState([]);

  const [selectedChildFilter, setSelectedChildFilter] = useState('all');
  const [onlyBestCut, setOnlyBestCut] = useState(false);
  const [selectedPhotoIds, setSelectedPhotoIds] = useState([]);
  const [isUploading, setIsUploading] = useState(false);

  // 유사 사진 묶음 / 다중 선택 사진 열기 모달 상태 ({ title, subtitle, items, sourceCardId })
  const [openedViewerData, setOpenedViewerData] = useState(null);

  // 원아 수첩 및 기준 사진 관리 상태
  const [activeChildId, setActiveChildId] = useState('');
  const [newTagInput, setNewTagInput] = useState('');
  const [newNoteInput, setNewNoteInput] = useState('');
  const [showAddChildModal, setShowAddChildModal] = useState(false);
  const [newChildName, setNewChildName] = useState('');
  const [newChildAge, setNewChildAge] = useState('');
  const [newChildPhotoFile, setNewChildPhotoFile] = useState(null);
  const [newChildPhotoPreview, setNewChildPhotoPreview] = useState('');
  const [isSavingChild, setIsSavingChild] = useState(false);

  const [showGuidelineModal, setShowGuidelineModal] = useState(false);
  const [newRuleCategory, setNewRuleCategory] = useState('표현 강조');
  const [newRuleText, setNewRuleText] = useState('');
  const [isAnalyzingDoc, setIsAnalyzingDoc] = useState(false);

  const [repChildId, setRepChildId] = useState('');
  const [repTitle, setRepTitle] = useState('');
  const [repFact, setRepFact] = useState('');
  const [repTone, setRepTone] = useState('warm');
  const [repResult, setRepResult] = useState('');
  const [repFeedback, setRepFeedback] = useState('');
  const [isGeneratingRep, setIsGeneratingRep] = useState(false);

  const [portChildId, setPortChildId] = useState('');
  const [portTitle, setPortTitle] = useState('');
  const [portFact, setPortFact] = useState('');
  const [portTheme, setPortTheme] = useState('pastel');
  const [portPhotoUrl, setPortPhotoUrl] = useState('');
  const [portResult, setPortResult] = useState('');
  const [portFeedback, setPortFeedback] = useState('');
  const [isGeneratingPort, setIsGeneratingPort] = useState(false);
  const [isExportingImage, setIsExportingImage] = useState(false);

  const [toast, setToast] = useState({ message: '', canUndo: false });
  const fileInputRef = useRef(null);
  const docInputRef = useRef(null);
  const portfolioCardRef = useRef(null);
  const childAvatarInputRef = useRef(null);

  const showToast = (message, canUndo = false) => {
    setToast({ message, canUndo });
  };

  useEffect(() => {
    if (!toast.message) return;
    const timer = setTimeout(() => setToast({ message: '', canUndo: false }), 4500);
    return () => clearTimeout(timer);
  }, [toast]);

  const handleToggleNavigation = () => {
    if (window.innerWidth < 768) {
      setIsMobileDrawerOpen((prev) => !prev);
    } else {
      setIsSidebarPinned((prev) => !prev);
    }
  };

  // 1. 로그인 세션 초기화 및 감시
  useEffect(() => {
    supabase.auth.getSession().then(({ data: { session } }) => {
      if (session?.user) {
        loadUserProfileAndData(session.user);
      }
    });

    const {
      data: { subscription },
    } = supabase.auth.onAuthStateChange((_event, session) => {
      if (session?.user) {
        loadUserProfileAndData(session.user);
      } else {
        setCurrentUser(null);
        setChildren([]);
        setPhotos([]);
        setLearnedRules(INITIAL_LEARNED_RULES);
        setSavedAlbums([]);
        setSavedReports([]);
        setSavedPortfolios([]);
        setActiveChildId('');
        setRepChildId('');
        setPortChildId('');
        setPortPhotoUrl('');
      }
    });

    return () => subscription.unsubscribe();
  }, []);

  // 2. 로그인 선생님 데이터 불러오기
  const loadUserProfileAndData = async (authUser) => {
    try {
      const { data: profile } = await supabase
        .from('profiles')
        .select('*')
        .eq('id', authUser.id)
        .single();

      const userObj = {
        id: authUser.id,
        email: authUser.email,
        name: profile?.name || authUser.user_metadata?.name || '선생님',
        centerName: profile?.center_name || authUser.user_metadata?.center_name || '해바라기반',
      };
      setCurrentUser(userObj);

      const { data: dbChildren } = await supabase
        .from('children')
        .select('*')
        .eq('user_id', authUser.id)
        .order('created_at', { ascending: true });

      if (dbChildren && dbChildren.length > 0) {
        const formattedChildren = dbChildren.map((c) => ({
          ...c,
          photoUrl: c.photo_url || '',
        }));
        setChildren(formattedChildren);
        setActiveChildId(formattedChildren[0].id);
        setRepChildId(formattedChildren[0].id);
        setPortChildId(formattedChildren[0].id);
      } else {
        setChildren([]);
        setActiveChildId('');
        setRepChildId('');
        setPortChildId('');
      }

      const { data: dbPhotos } = await supabase
        .from('photos')
        .select('*')
        .eq('user_id', authUser.id)
        .order('created_at', { ascending: false });

      if (dbPhotos && dbPhotos.length > 0) {
        const formattedPhotos = dbPhotos.map((p) => {
          const singleItem = {
            id: p.id,
            url: p.url,
            storagePath: p.storage_path,
            title: p.title,
            activity: p.activity,
            childIds: p.child_ids || [],
            isBest: p.is_best,
            date: p.date,
          };
          return {
            ...singleItem,
            similarCount: p.similar_count || 1,
            groupedItems: [singleItem],
          };
        });
        setPhotos(formattedPhotos);
        setPortPhotoUrl(formattedPhotos[0].url);
      } else {
        setPhotos([]);
        setPortPhotoUrl('');
      }

      const { data: dbRules } = await supabase
        .from('learned_rules')
        .select('*')
        .eq('user_id', authUser.id)
        .order('created_at', { ascending: false });

      if (dbRules && dbRules.length > 0) {
        setLearnedRules(dbRules);
      } else {
        setLearnedRules(INITIAL_LEARNED_RULES);
      }

      const { data: dbArchives } = await supabase
        .from('archives')
        .select('*')
        .eq('user_id', authUser.id)
        .order('created_at', { ascending: false });

      if (dbArchives) {
        setSavedAlbums(
          dbArchives
            .filter((a) => a.archive_type === 'album')
            .map((a) => ({
              id: a.id,
              childId: a.child_id,
              title: a.title,
              date: a.date,
              photoUrls: a.photo_urls || [],
            }))
        );
        setSavedReports(
          dbArchives
            .filter((a) => a.archive_type === 'report')
            .map((a) => ({
              id: a.id,
              childId: a.child_id,
              title: a.title,
              date: a.date,
              content: a.content,
            }))
        );
        setSavedPortfolios(
          dbArchives
            .filter((a) => a.archive_type === 'portfolio')
            .map((a) => ({
              id: a.id,
              childId: a.child_id,
              title: a.title,
              date: a.date,
              theme: a.theme || 'pastel',
              content: a.content,
              photoUrl: a.photo_url,
            }))
        );
      }
    } catch (err) {
      console.error('데이터 로드 오류:', err);
    }
  };

  const pushUndoSnapshot = (actionLabel) => {
    setUndoStack((prev) => [
      ...prev.slice(-19),
      {
        label: actionLabel,
        photos: [...photos],
        children: JSON.parse(JSON.stringify(children)),
        learnedRules: [...learnedRules],
        savedAlbums: [...savedAlbums],
        savedReports: [...savedReports],
        savedPortfolios: [...savedPortfolios],
        selectedPhotoIds: [...selectedPhotoIds],
      },
    ]);
  };

  const handleUndo = () => {
    if (undoStack.length === 0) {
      showToast('되돌릴 이전 작업 내역이 없습니다.');
      return;
    }
    const last = undoStack[undoStack.length - 1];
    setPhotos(last.photos);
    setChildren(last.children);
    setLearnedRules(last.learnedRules);
    setSavedAlbums(last.savedAlbums);
    setSavedReports(last.savedReports);
    setSavedPortfolios(last.savedPortfolios);
    setSelectedPhotoIds(last.selectedPhotoIds);
    setUndoStack((prev) => prev.slice(0, -1));
    showToast(`'${last.label}' 작업을 실행 취소했습니다.`, false);
  };

  useEffect(() => {
    const onKeyDown = (e) => {
      if ((e.ctrlKey || e.metaKey) && e.key.toLowerCase() === 'z') {
        const tag = document.activeElement?.tagName;
        if (tag === 'INPUT' || tag === 'TEXTAREA') return;
        if (undoStack.length > 0) {
          e.preventDefault();
          handleUndo();
        }
      }
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  });

  const requireAuth = (targetTab = null, callback = null) => {
    setIsMobileDrawerOpen(false);
    if (currentUser) {
      if (targetTab) setActiveTab(targetTab);
      if (callback) callback();
      return true;
    }
    setPendingTabAfterLogin(targetTab);
    setAuthMode('login');
    setAuthError('');
    setShowAuthModal(true);
    return false;
  };

  const handleNavClick = (item) => {
    setIsMobileDrawerOpen(false);
    if (item.requiresAuth) {
      requireAuth(item.id);
    } else {
      setActiveTab(item.id);
    }
  };

  const handleAuthSubmit = async (e) => {
    e.preventDefault();
    setAuthError('');
    if (!authEmail.trim() || !authPassword.trim()) {
      setAuthError('이메일과 비밀번호를 모두 입력해 주세요.');
      return;
    }

    setIsSubmittingAuth(true);
    try {
      if (authMode === 'signup') {
        if (!authName.trim()) {
          setAuthError('선생님 성함을 입력해 주세요.');
          setIsSubmittingAuth(false);
          return;
        }
        const { data, error } = await supabase.auth.signUp({
          email: authEmail.trim(),
          password: authPassword.trim(),
          options: {
            data: {
              name: authName.trim(),
              center_name: authCenterName.trim() || '해바라기반',
            },
          },
        });

        if (error) throw error;

        if (data.user) {
          await supabase.from('profiles').upsert({
            id: data.user.id,
            email: authEmail.trim(),
            name: authName.trim(),
            center_name: authCenterName.trim() || '해바라기반',
          });
        }

        setShowAuthModal(false);
        showToast(`${authName.trim()} 선생님, EduAid 가입을 환영합니다!`);
        if (pendingTabAfterLogin) {
          setActiveTab(pendingTabAfterLogin);
          setPendingTabAfterLogin(null);
        }
      } else {
        const { error } = await supabase.auth.signInWithPassword({
          email: authEmail.trim(),
          password: authPassword.trim(),
        });

        if (error) throw error;

        setShowAuthModal(false);
        showToast('로그인되었습니다. 원아 수첩과 EduAid AI가 연결되었습니다.');
        if (pendingTabAfterLogin) {
          setActiveTab(pendingTabAfterLogin);
          setPendingTabAfterLogin(null);
        }
      }
    } catch (err) {
      setAuthError(err.message || '로그인 처리 중 오류가 발생했습니다.');
    } finally {
      setIsSubmittingAuth(false);
    }
  };

  const handleLogout = async () => {
    await supabase.auth.signOut();
    setIsMobileDrawerOpen(false);
    setActiveTab('photos');
    showToast('로그아웃되었습니다. 사진 자동 정리 미리보기는 계속 이용 가능합니다.');
  };

  const totalArchiveCount =
    savedAlbums.length + savedReports.length + savedPortfolios.length;

  const navItems = [
    {
      id: 'photos',
      label: '사진 자동 정리',
      shortLabel: '사진정리',
      desc: '유사 사진 묶음 · 얼굴 분류',
      icon: Camera,
      requiresAuth: false,
    },
    {
      id: 'children',
      label: '우리 반 원아 수첩',
      shortLabel: '원아수첩',
      desc: '기준 사진 · 성격 · 관찰 메모',
      icon: Users,
      requiresAuth: true,
    },
    {
      id: 'report',
      label: 'AI 레포트 카드',
      shortLabel: '레포트',
      desc: '알림장 · 관찰일지 자동 작성',
      icon: FileText,
      requiresAuth: true,
    },
    {
      id: 'portfolio',
      label: 'AI 포트폴리오',
      shortLabel: '포트폴리오',
      desc: '사진+글 성장 카드뉴스 제작',
      icon: LayoutGrid,
      requiresAuth: true,
    },
    {
      id: 'archive',
      label: '나의 보관함',
      shortLabel: '보관함',
      desc: `앨범 · 레포트 · 포트폴리오 (${totalArchiveCount})`,
      icon: FolderHeart,
      requiresAuth: true,
    },
  ];

  const matchChildForUploadedPhoto = (fileName, idx) => {
    if (children.length === 0) return null;

    const byName = children.find((c) => fileName.includes(c.name));
    if (byName) return byName;

    const childrenWithPhoto = children.filter((c) => Boolean(c.photoUrl));
    if (childrenWithPhoto.length > 0) {
      return childrenWithPhoto[idx % childrenWithPhoto.length];
    }

    return children[idx % children.length];
  };

  const buildGroupedPhotoCards = (rawItems) => {
    const groups = [];
    rawItems.forEach((item) => {
      const existingGroup = groups.find((g) => {
        const sameChild =
          JSON.stringify(g.childIds) === JSON.stringify(item.childIds) &&
          g.date === item.date;
        if (!sameChild) return false;
        if (g.signature && item.signature) {
          return areSignaturesSimilar(g.signature, item.signature);
        }
        return false;
      });

      if (existingGroup) {
        existingGroup.groupedItems.push(item);
        existingGroup.similarCount = existingGroup.groupedItems.length;
        if (item.isBest) existingGroup.isBest = true;
      } else {
        groups.push({
          ...item,
          similarCount: 1,
          groupedItems: [item],
        });
      }
    });
    return groups;
  };

  const handleBulkUpload = async (e) => {
    const files = Array.from(e.target.files || []);
    if (files.length === 0) return;

    setIsUploading(true);
    pushUndoSnapshot('사진 대량 업로드');
    const today = getTodayStr();

    try {
      if (currentUser) {
        const rawUploaded = [];
        for (let idx = 0; idx < files.length; idx++) {
          const file = files[idx];
          const sig = await computeQuickImageSignature(file);
          const ext = file.name.split('.').pop() || 'jpg';
          const filePath = `${currentUser.id}/${Date.now()}_${idx}.${ext}`;

          const { error: uploadError } = await supabase.storage
            .from('eduaid-photos')
            .upload(filePath, file);

          if (uploadError) {
            console.error('사진 저장 실패:', uploadError);
            continue;
          }

          const { data: urlData } = supabase.storage
            .from('eduaid-photos')
            .getPublicUrl(filePath);

          const matchedChild = matchChildForUploadedPhoto(file.name, idx);
          const isMatchedByProfile = Boolean(matchedChild?.photoUrl);

          const photoRecord = {
            id: `up_${Date.now()}_${idx}`,
            url: urlData.publicUrl,
            storagePath: filePath,
            title: file.name.replace(/\.[^/.]+$/, ''),
            activity: matchedChild
              ? isMatchedByProfile
                ? `${matchedChild.name} 기준 사진 비교 분류`
                : '오늘의 교실 활동 (AI 자동분류)'
              : '미분류 활동 사진',
            childIds: matchedChild ? [matchedChild.id] : [],
            isBest: idx % 2 === 0,
            date: today,
            signature: sig,
          };

          await supabase.from('photos').insert({
            id: photoRecord.id,
            user_id: currentUser.id,
            url: photoRecord.url,
            storage_path: photoRecord.storagePath,
            title: photoRecord.title,
            activity: photoRecord.activity,
            child_ids: photoRecord.childIds,
            is_best: photoRecord.isBest,
            similar_count: 1,
            date: photoRecord.date,
          });

          rawUploaded.push(photoRecord);
        }

        if (rawUploaded.length > 0) {
          const groupedCards = buildGroupedPhotoCards(rawUploaded);
          setPhotos((prev) => [...groupedCards, ...prev]);
          if (!portPhotoUrl) setPortPhotoUrl(groupedCards[0].url);

          const bundledCount = groupedCards.filter((g) => g.similarCount > 1).length;
          showToast(
            bundledCount > 0
              ? `총 ${rawUploaded.length}장을 올렸으며, 유사한 사진 ${bundledCount}개 묶음 폴더로 정리했습니다!`
              : `총 ${rawUploaded.length}장의 사진이 자동 저장 및 분류되었습니다!`,
            true
          );
        } else {
          showToast('사진 올리기 중 오류가 발생했습니다. 잠시 후 다시 시도해 주세요.');
        }
      } else {
        const rawGuest = [];
        for (let idx = 0; idx < files.length; idx++) {
          const file = files[idx];
          const sig = await computeQuickImageSignature(file);
          const matchedChild = matchChildForUploadedPhoto(file.name, idx);
          rawGuest.push({
            id: `guest_${Date.now()}_${idx}`,
            url: URL.createObjectURL(file),
            title: file.name.replace(/\.[^/.]+$/, ''),
            activity: '오늘의 교실 활동 (미리보기 체험)',
            childIds: matchedChild ? [matchedChild.id] : [],
            isBest: idx % 2 === 0,
            date: today,
            signature: sig,
          });
        }
        const groupedGuest = buildGroupedPhotoCards(rawGuest);
        setPhotos((prev) => [...groupedGuest, ...prev]);
        showToast(
          `${files.length}장 미리보기 분류 완료! 유사 사진 묶음을 더블 클릭하면 전체 사진을 볼 수 있습니다.`,
          true
        );
      }
    } finally {
      setIsUploading(false);
      if (e.target) e.target.value = '';
    }
  };

  // 단일 폴더 카드 열기 (더블 클릭 또는 배지 클릭 시)
  const openSingleFolderCard = (card) => {
    const items = card.groupedItems || [card];
    setOpenedViewerData({
      title: card.title,
      subtitle: `${card.activity} · ${card.date}`,
      items,
      isMultiSelection: false,
      sourceCardId: card.id,
    });
  };

  // 선택란에서 [묶음 열기] 버튼 클릭 시: 1개면 해당 폴더를, 2개 이상이면 선택한 모든 카드 안의 사진을 전부 모아서 열기
  const handleOpenSelectedFolder = () => {
    if (selectedPhotoIds.length === 0) return;
    const selectedCards = photos.filter((p) => selectedPhotoIds.includes(p.id));
    if (selectedCards.length === 0) return;

    if (selectedCards.length === 1) {
      openSingleFolderCard(selectedCards[0]);
      return;
    }

    const allItems = selectedCards.flatMap((card) => card.groupedItems || [card]);
    setOpenedViewerData({
      title: `선택한 ${selectedCards.length}개 항목 모음`,
      subtitle: `체크된 전체 사진 ${allItems.length}장 한눈에 보기`,
      items: allItems,
      isMultiSelection: true,
      sourceCardId: null,
    });
  };

  // 열려 있는 뷰어 모달 안에서 개별 사진 1장 삭제
  const handleDeletePhotoInsideViewer = async (targetItem) => {
    if (!openedViewerData) return;
    pushUndoSnapshot('사진 삭제');

    if (currentUser && targetItem.id.startsWith('up_')) {
      await supabase.from('photos').delete().eq('id', targetItem.id);
      if (targetItem.storagePath) {
        await supabase.storage.from('eduaid-photos').remove([targetItem.storagePath]);
      }
    }

    // 전체 photos 목록에서 해당 item 제거 (단일 카드면 카드 삭제, 묶음이면 내부 항목 제거)
    setPhotos((prev) =>
      prev
        .map((card) => {
          const items = card.groupedItems || [card];
          const filtered = items.filter((i) => i.id !== targetItem.id);
          if (filtered.length === 0) return null;
          if (filtered.length === items.length) return card;
          return {
            ...card,
            id: filtered[0].id,
            url: filtered[0].url,
            title: filtered[0].title,
            similarCount: filtered.length,
            groupedItems: filtered,
          };
        })
        .filter(Boolean)
    );

    const remainingInViewer = openedViewerData.items.filter((i) => i.id !== targetItem.id);
    if (remainingInViewer.length === 0) {
      setOpenedViewerData(null);
      showToast('모든 사진이 삭제되어 창을 닫았습니다.', true);
    } else {
      setOpenedViewerData({
        ...openedViewerData,
        items: remainingInViewer,
      });
      showToast('해당 사진 1장을 삭제했습니다.', true);
    }
  };

  const handleDeleteSinglePhoto = async (e, photo) => {
    e.stopPropagation();
    pushUndoSnapshot('사진 삭제');
    const itemsToDelete = photo.groupedItems || [photo];
    setPhotos((prev) => prev.filter((p) => p.id !== photo.id));
    setSelectedPhotoIds((prev) => prev.filter((id) => id !== photo.id));

    if (currentUser) {
      const dbIds = itemsToDelete.filter((i) => i.id.startsWith('up_')).map((i) => i.id);
      const storagePaths = itemsToDelete.filter((i) => i.storagePath).map((i) => i.storagePath);
      if (dbIds.length > 0) await supabase.from('photos').delete().in('id', dbIds);
      if (storagePaths.length > 0)
        await supabase.storage.from('eduaid-photos').remove(storagePaths);
    }
    showToast('사진이 삭제되었습니다.', true);
  };

  const handleDeleteSelectedPhotos = async () => {
    if (selectedPhotoIds.length === 0) return;
    const count = selectedPhotoIds.length;
    const targets = photos.filter((p) => selectedPhotoIds.includes(p.id));
    pushUndoSnapshot(`선택 사진 ${count}개 삭제`);
    setPhotos((prev) => prev.filter((p) => !selectedPhotoIds.includes(p.id)));
    setSelectedPhotoIds([]);

    if (currentUser) {
      const allItems = targets.flatMap((t) => t.groupedItems || [t]);
      const dbIds = allItems.filter((p) => p.id.startsWith('up_')).map((p) => p.id);
      const storagePaths = allItems.filter((p) => p.storagePath).map((p) => p.storagePath);
      if (dbIds.length > 0) await supabase.from('photos').delete().in('id', dbIds);
      if (storagePaths.length > 0)
        await supabase.storage.from('eduaid-photos').remove(storagePaths);
    }
    showToast(`선택한 ${count}개 항목이 삭제되었습니다.`, true);
  };

  const handleSaveSelectedToAlbum = () => {
    if (selectedPhotoIds.length === 0) return;
    requireAuth(null, async () => {
      pushUndoSnapshot('사진 앨범 저장');
      const chosenCards = photos.filter((p) => selectedPhotoIds.includes(p.id));
      const allChosenPhotos = chosenCards.flatMap((c) => c.groupedItems || [c]);
      const firstChildId = chosenCards[0]?.childIds[0] || children[0]?.id || '';
      const targetChild = children.find((c) => c.id === firstChildId);
      const today = getTodayStr();

      const newAlbum = {
        id: `alb_${Date.now()}`,
        childId: targetChild?.id || '',
        title: targetChild
          ? `${targetChild.name}의 활동 사진 앨범 (${allChosenPhotos.length}장)`
          : `우리 반 활동 사진 앨범 (${allChosenPhotos.length}장)`,
        date: today,
        photoUrls: allChosenPhotos.map((p) => p.url),
      };

      setSavedAlbums((prev) => [newAlbum, ...prev]);
      setSelectedPhotoIds([]);

      await supabase.from('archives').insert({
        id: newAlbum.id,
        user_id: currentUser.id,
        archive_type: 'album',
        child_id: newAlbum.childId || null,
        title: newAlbum.title,
        date: newAlbum.date,
        photo_urls: newAlbum.photoUrls,
      });

      showToast('나의 보관함 > [사진 앨범]에 저장되었습니다!', true);
    });
  };

  const sendSelectedToService = (targetService) => {
    if (selectedPhotoIds.length === 0) return;
    requireAuth(targetService, () => {
      const firstPhoto = photos.find((p) => p.id === selectedPhotoIds[0]);
      if (!firstPhoto) return;
      const cid = firstPhoto.childIds[0] || children[0]?.id || '';
      if (targetService === 'report') {
        if (cid) setRepChildId(cid);
        setRepTitle(firstPhoto.title);
        showToast('선택한 사진 정보가 [AI 레포트 카드]에 연결되었습니다.');
      } else if (targetService === 'portfolio') {
        if (cid) setPortChildId(cid);
        setPortTitle(firstPhoto.title);
        setPortPhotoUrl(firstPhoto.url);
        showToast('선택한 사진이 [AI 포트폴리오]에 연결되었습니다.');
      }
    });
  };

  const handleAnalyzeTemplateDoc = async (e) => {
    const files = Array.from(e.target.files || []);
    if (files.length === 0) return;

    setIsAnalyzingDoc(true);
    pushUndoSnapshot('우리 원 양식 학습 추가');
    const today = getTodayStr();

    try {
      const file = files[0];
      const fileName = file.name;
      const lowerName = fileName.toLowerCase();
      let rawText = '';

      if (lowerName.endsWith('.txt') || lowerName.endsWith('.md') || lowerName.endsWith('.csv')) {
        rawText = await file.text();
      } else {
        rawText = `파일명: ${fileName}. 유치원·어린이집 학부모 상담 및 알림장 관찰일지 양식입니다. 긍정적이고 정중한 어조를 사용하며 구체적인 행동 사례와 누리과정 발달 의미를 연결하여 작성합니다.`;
      }

      const aiRules = await extractRulesFromTextWithAI(fileName, rawText);
      const formattedRules = aiRules.map((r, idx) => ({
        id: `rule_${Date.now()}_${idx}`,
        category: r.category || '양식 규칙',
        text: r.text,
      }));

      setUploadedSampleFiles((prev) => [
        { id: `doc_${Date.now()}`, name: fileName, date: today },
        ...prev,
      ]);
      setLearnedRules((prev) => [...formattedRules, ...prev]);

      if (currentUser) {
        await supabase.from('learned_rules').insert(
          formattedRules.map((r) => ({
            id: r.id,
            user_id: currentUser.id,
            category: r.category,
            text: r.text,
          }))
        );
      }

      showToast(
        `EduAid AI가 '${fileName}' 문서를 분석해 핵심 규칙 ${formattedRules.length}가지를 추출했습니다!`,
        true
      );
    } catch (err) {
      console.error('문서 분석 오류:', err);
      showToast(`문서 분석 오류: ${err.message}`);
    } finally {
      setIsAnalyzingDoc(false);
      if (e.target) e.target.value = '';
    }
  };

  const handleAddCustomRule = async () => {
    if (!newRuleText.trim()) return;
    pushUndoSnapshot('작성 규칙 추가');
    const newRule = {
      id: `custom_${Date.now()}`,
      category: newRuleCategory,
      text: newRuleText.trim(),
    };
    setLearnedRules((prev) => [newRule, ...prev]);
    setNewRuleText('');

    if (currentUser) {
      await supabase.from('learned_rules').insert({
        id: newRule.id,
        user_id: currentUser.id,
        category: newRule.category,
        text: newRule.text,
      });
    }
    showToast('새로운 작성 규칙이 저장되었습니다.', true);
  };

  const handleDeleteRule = async (id) => {
    pushUndoSnapshot('작성 규칙 삭제');
    setLearnedRules((prev) => prev.filter((r) => r.id !== id));
    if (currentUser) {
      await supabase.from('learned_rules').delete().eq('id', id);
    }
    showToast('작성 규칙이 삭제되었습니다.', true);
  };

  const togglePhotoSelect = (photoId) => {
    setSelectedPhotoIds((prev) =>
      prev.includes(photoId) ? prev.filter((id) => id !== photoId) : [...prev, photoId]
    );
  };

  const filteredPhotos = photos.filter((photo) => {
    const matchChild =
      selectedChildFilter === 'all' || photo.childIds.includes(selectedChildFilter);
    const matchBest = !onlyBestCut || photo.isBest;
    return matchChild && matchBest;
  });

  const syncChildToDb = async (updatedChild) => {
    if (!currentUser) return;
    await supabase
      .from('children')
      .update({
        tags: updatedChild.tags,
        notes: updatedChild.notes,
        photo_url: updatedChild.photoUrl || null,
      })
      .eq('id', updatedChild.id);
  };

  const uploadChildReferencePhoto = async (childId, file) => {
    if (!file) return '';
    if (currentUser) {
      const ext = file.name.split('.').pop() || 'jpg';
      const filePath = `${currentUser.id}/profiles/${childId}_${Date.now()}.${ext}`;
      const { error } = await supabase.storage
        .from('eduaid-photos')
        .upload(filePath, file);
      if (!error) {
        const { data } = supabase.storage.from('eduaid-photos').getPublicUrl(filePath);
        return data.publicUrl;
      }
    }
    return URL.createObjectURL(file);
  };

  const handleUpdateActiveChildPhoto = async (e) => {
    const file = e.target.files?.[0];
    if (!file || !activeChild) return;
    pushUndoSnapshot('원아 기준 사진 등록');
    const uploadedUrl = await uploadChildReferencePhoto(activeChild.id, file);
    if (!uploadedUrl) return;

    let targetUpdated = null;
    setChildren((prev) =>
      prev.map((c) => {
        if (c.id === activeChild.id) {
          targetUpdated = { ...c, photoUrl: uploadedUrl };
          return targetUpdated;
        }
        return c;
      })
    );
    if (targetUpdated) await syncChildToDb(targetUpdated);
    showToast(`${activeChild.name}의 기준 얼굴 사진이 등록되었습니다! 이후 올리는 사진과 자동 비교됩니다.`, true);
    e.target.value = '';
  };

  const handleAddTag = async () => {
    if (!newTagInput.trim() || !activeChild) return;
    pushUndoSnapshot('원아 성향 태그 추가');
    const formatted = newTagInput.startsWith('#') ? newTagInput.trim() : `#${newTagInput.trim()}`;
    let targetUpdated = null;
    setChildren((prev) =>
      prev.map((c) => {
        if (c.id === activeChild.id) {
          targetUpdated = { ...c, tags: [...new Set([...c.tags, formatted])] };
          return targetUpdated;
        }
        return c;
      })
    );
    setNewTagInput('');
    if (targetUpdated) await syncChildToDb(targetUpdated);
    showToast('아이 특성 태그가 저장되었습니다.', true);
  };

  const handleAddNote = async () => {
    if (!newNoteInput.trim() || !activeChild) return;
    pushUndoSnapshot('원아 관찰 메모 추가');
    const today = getTodayStr();
    let targetUpdated = null;
    setChildren((prev) =>
      prev.map((c) => {
        if (c.id === activeChild.id) {
          targetUpdated = {
            ...c,
            notes: [
              { id: `note_${Date.now()}`, date: today, text: newNoteInput.trim() },
              ...c.notes,
            ],
          };
          return targetUpdated;
        }
        return c;
      })
    );
    setNewNoteInput('');
    if (targetUpdated) await syncChildToDb(targetUpdated);
    showToast('관찰 기록이 원아 수첩에 저장되었습니다.', true);
  };

  const handleCreateChild = async () => {
    if (!newChildName.trim()) return;
    setIsSavingChild(true);
    pushUndoSnapshot('새 원아 등록');
    try {
      const childId = `c_${Date.now()}`;
      let uploadedPhotoUrl = '';
      if (newChildPhotoFile) {
        uploadedPhotoUrl = await uploadChildReferencePhoto(childId, newChildPhotoFile);
      }

      const newObj = {
        id: childId,
        name: newChildName.trim(),
        age: newChildAge.trim() || `만 4세 (${currentUser?.centerName || '해바라기반'})`,
        avatar: '🧒🏻',
        photoUrl: uploadedPhotoUrl,
        color: 'bg-amber-100 text-amber-900 border-amber-300',
        tags: [],
        notes: [],
      };
      setChildren((prev) => [...prev, newObj]);
      setActiveChildId(newObj.id);
      if (!repChildId) setRepChildId(newObj.id);
      if (!portChildId) setPortChildId(newObj.id);

      setNewChildName('');
      setNewChildAge('');
      setNewChildPhotoFile(null);
      setNewChildPhotoPreview('');
      setShowAddChildModal(false);

      if (currentUser) {
        await supabase.from('children').insert({
          id: newObj.id,
          user_id: currentUser.id,
          name: newObj.name,
          age: newObj.age,
          avatar: newObj.avatar,
          photo_url: newObj.photoUrl || null,
          color: newObj.color,
          tags: newObj.tags,
          notes: newObj.notes,
        });
      }
      showToast(
        uploadedPhotoUrl
          ? `${newObj.name} 원아와 기준 얼굴 사진이 등록되었습니다!`
          : `${newObj.name} 원아가 원아 수첩에 등록되었습니다.`,
        true
      );
    } finally {
      setIsSavingChild(false);
    }
  };

  const handleGenerateReport = async (feedbackInstruction = '') => {
    const targetChild = children.find((c) => c.id === repChildId) || children[0];
    if (!targetChild) {
      showToast('먼저 [우리 반 원아 수첩]에서 원아를 등록해 주세요.');
      return;
    }
    if (!repTitle.trim() || !repFact.trim()) {
      showToast('활동명과 핵심 행동 팩트를 입력해 주세요.');
      return;
    }
    setIsGeneratingRep(true);

    try {
      const generatedText = await generateReportWithAI({
        child: targetChild,
        title: repTitle,
        fact: repFact,
        tone: repTone,
        learnedRules,
        previousDraft: repResult,
        feedback: feedbackInstruction,
      });

      setRepResult(generatedText);
      if (feedbackInstruction.trim()) {
        setRepFeedback('');
        showToast('피드백을 반영하여 레포트 카드를 수정했습니다!');
      } else {
        showToast(`원아 수첩과 학습 규칙(${learnedRules.length}건)을 반영해 레포트 카드를 생성했습니다!`);
      }
    } catch (err) {
      console.error('AI 레포트 생성 오류:', err);
      showToast(`AI 생성 오류: ${err.message}`);
    } finally {
      setIsGeneratingRep(false);
    }
  };

  const handleSaveReportToArchive = async () => {
    if (!repResult.trim()) return;
    pushUndoSnapshot('레포트 카드 보관함 저장');
    const targetChild = children.find((c) => c.id === repChildId) || children[0];
    const today = getTodayStr();
    const newRep = {
      id: `rep_${Date.now()}`,
      childId: targetChild?.id || '',
      title: repTitle || '일상 놀이 레포트 카드',
      date: today,
      content: repResult,
    };
    setSavedReports((prev) => [newRep, ...prev]);

    if (currentUser) {
      await supabase.from('archives').insert({
        id: newRep.id,
        user_id: currentUser.id,
        archive_type: 'report',
        child_id: newRep.childId || null,
        title: newRep.title,
        date: newRep.date,
        content: newRep.content,
      });
    }
    showToast('나의 보관함 > [레포트 카드]에 영구 저장되었습니다!', true);
  };

  const handleGeneratePortfolio = async (feedbackInstruction = '') => {
    const targetChild = children.find((c) => c.id === portChildId) || children[0];
    if (!targetChild) {
      showToast('먼저 [우리 반 원아 수첩]에서 원아를 등록해 주세요.');
      return;
    }
    if (!portTitle.trim() || !portFact.trim()) {
      showToast('포트폴리오 제목과 활동 스토리 핵심 내용을 입력해 주세요.');
      return;
    }
    setIsGeneratingPort(true);

    try {
      const generatedCaption = await generatePortfolioWithAI({
        child: targetChild,
        title: portTitle,
        fact: portFact,
        learnedRules,
        previousDraft: portResult,
        feedback: feedbackInstruction,
      });

      setPortResult(generatedCaption);
      if (feedbackInstruction.trim()) {
        setPortFeedback('');
        showToast('피드백을 반영하여 포트폴리오 문구를 수정했습니다!');
      } else {
        showToast('맞춤형 성장 포트폴리오 카드 문구가 완성되었습니다!');
      }
    } catch (err) {
      console.error('AI 포트폴리오 생성 오류:', err);
      showToast(`AI 생성 오류: ${err.message}`);
    } finally {
      setIsGeneratingPort(false);
    }
  };

  const handleDownloadPortfolioPng = async (targetElement, childName, titleText) => {
    if (!targetElement) return;
    setIsExportingImage(true);
    try {
      const canvas = await html2canvas(targetElement, {
        scale: 2,
        useCORS: true,
        allowTaint: false,
        backgroundColor: '#ffffff',
      });
      const dataUrl = canvas.toDataURL('image/png');
      const link = document.createElement('a');
      const safeTitle = (titleText || '성장포트폴리오').replace(/[^가-힣a-zA-Z0-9_-]/g, '_');
      link.download = `EduAid_${childName || '원아'}_${safeTitle}.png`;
      link.href = dataUrl;
      link.click();
      showToast('포트폴리오 카드뉴스 이미지(.png)가 다운로드되었습니다!');
    } catch (err) {
      console.error('이미지 다운로드 오류:', err);
      showToast('이미지 저장 중 오류가 발생했습니다. 직접 올린 사진을 선택해 보세요!');
    } finally {
      setIsExportingImage(false);
    }
  };

  const handleSavePortfolioToArchive = async () => {
    if (!portResult.trim()) return;
    pushUndoSnapshot('포트폴리오 보관함 저장');
    const targetChild = children.find((c) => c.id === portChildId) || children[0];
    const today = getTodayStr();
    const newPort = {
      id: `port_${Date.now()}`,
      childId: targetChild?.id || '',
      title: portTitle || '성장 활동 포트폴리오',
      date: today,
      theme: portTheme,
      content: portResult,
      photoUrl: portPhotoUrl,
    };
    setSavedPortfolios((prev) => [newPort, ...prev]);

    if (currentUser) {
      await supabase.from('archives').insert({
        id: newPort.id,
        user_id: currentUser.id,
        archive_type: 'portfolio',
        child_id: newPort.childId || null,
        title: newPort.title,
        date: newPort.date,
        theme: newPort.theme,
        content: newPort.content,
        photo_url: newPort.photoUrl,
      });
    }
    showToast('나의 보관함 > [포트폴리오 카드]에 영구 저장되었습니다!', true);
  };

  const handleDeleteArchiveItem = async (type, id) => {
    pushUndoSnapshot('보관함 항목 삭제');
    if (type === 'album') setSavedAlbums((prev) => prev.filter((a) => a.id !== id));
    if (type === 'report') setSavedReports((prev) => prev.filter((r) => r.id !== id));
    if (type === 'portfolio') setSavedPortfolios((prev) => prev.filter((p) => p.id !== id));

    if (currentUser) {
      await supabase.from('archives').delete().eq('id', id);
    }
    showToast('보관함에서 삭제되었습니다.', true);
  };

  const activeChild = children.find((c) => c.id === activeChildId) || children[0] || null;
  const repChild = children.find((c) => c.id === repChildId) || children[0] || null;
  const portChild = children.find((c) => c.id === portChildId) || children[0] || null;
  const todayFormatted = getTodayStr();

  const renderChildAvatar = (child, sizeClass = 'w-10 h-10 text-xl') => {
    if (child?.photoUrl) {
      return (
        <img
          src={child.photoUrl}
          alt={child.name}
          className={`${sizeClass} rounded-2xl object-cover border border-amber-300 shrink-0`}
        />
      );
    }
    return (
      <div
        className={`${sizeClass} rounded-2xl bg-amber-100/80 flex items-center justify-center shrink-0`}
      >
        <span>{child?.avatar || '🧒🏻'}</span>
      </div>
    );
  };

  const activeChildMatchedPhotos = activeChild
    ? photos.filter((p) => p.childIds.includes(activeChild.id))
    : [];

  return (
    <div className="min-h-screen bg-[#FDFBF7] text-stone-800 flex flex-col font-sans overflow-x-hidden">
      {/* ================= 상단 헤더 ================= */}
      <header className="bg-white/95 backdrop-blur-xs border-b border-amber-200/80 px-3 sm:px-5 py-2.5 sm:py-3 flex items-center justify-between gap-2 sticky top-0 z-30 shadow-2xs">
        <div className="flex items-center gap-2 sm:gap-3 min-w-0">
          <button
            onClick={handleToggleNavigation}
            title="전체 메뉴 열기 / 고정"
            aria-label="전체 메뉴 열기"
            className={`p-2 sm:p-2.5 rounded-xl border transition cursor-pointer shrink-0 ${
              isMobileDrawerOpen || isSidebarPinned
                ? 'bg-amber-100 border-amber-300 text-amber-900'
                : 'bg-stone-50 border-stone-200 text-stone-700 hover:bg-amber-50'
            }`}
          >
            <Menu className="w-5 h-5" />
          </button>

          <div
            onClick={() => setActiveTab('photos')}
            className="flex items-center gap-2 sm:gap-2.5 cursor-pointer min-w-0"
          >
            <div className="w-8 h-8 sm:w-9 sm:h-9 rounded-xl sm:rounded-2xl bg-gradient-to-br from-amber-400 to-orange-500 flex items-center justify-center text-white shadow-2xs shrink-0">
              <GraduationCap className="w-4 h-4 sm:w-5 sm:h-5" />
            </div>
            <div className="min-w-0">
              <div className="flex items-center gap-1.5 sm:gap-2">
                <h1 className="text-base sm:text-xl font-black tracking-tight text-stone-900 shrink-0">
                  Edu<span className="text-amber-500">Aid</span>
                </h1>
                {currentUser ? (
                  <span className="inline-flex items-center gap-1 text-[11px] sm:text-xs font-semibold px-2 py-0.5 rounded-full bg-emerald-100 text-emerald-800 truncate max-w-[96px] sm:max-w-none">
                    <CloudCheck className="w-3 h-3 shrink-0" />
                    <span className="truncate">{currentUser.name}</span>
                  </span>
                ) : (
                  <span className="text-[11px] sm:text-xs font-semibold px-2 py-0.5 rounded-full bg-stone-100 text-stone-600 shrink-0">
                    미리보기 체험
                  </span>
                )}
              </div>
              <p className="text-[11px] text-stone-500 hidden lg:block">
                유치원 · 어린이집 선생님을 위한 AI 사진 정리 및 레포트·포트폴리오 솔루션
              </p>
            </div>
          </div>
        </div>

        <div className="flex items-center gap-1.5 sm:gap-2 shrink-0">
          {undoStack.length > 0 && (
            <button
              onClick={handleUndo}
              title="직전 작업 실행 취소"
              className="flex items-center gap-1 p-2 sm:px-3 sm:py-2 rounded-xl border bg-white hover:bg-stone-100 text-stone-800 border-stone-300 text-xs font-bold transition cursor-pointer"
            >
              <Undo2 className="w-4 h-4" />
              <span className="hidden md:inline">실행 취소</span>
              <span className="px-1.5 rounded-full bg-stone-200 text-stone-700 text-[10px]">
                {undoStack.length}
              </span>
            </button>
          )}

          <button
            onClick={() => requireAuth(null, () => setShowGuidelineModal(true))}
            title="우리 원 양식 학습"
            className="hidden sm:flex items-center gap-1.5 px-3 py-2 rounded-xl bg-amber-50 hover:bg-amber-100 text-amber-900 border border-amber-200 text-xs md:text-sm font-bold transition cursor-pointer"
          >
            <BookOpen className="w-4 h-4 text-amber-600" />
            <span>양식 학습</span>
            {!currentUser && <Lock className="w-3.5 h-3.5 text-amber-600" />}
          </button>

          <input
            ref={fileInputRef}
            type="file"
            multiple
            accept="image/*"
            onChange={handleBulkUpload}
            className="hidden"
          />
          <button
            onClick={() => fileInputRef.current?.click()}
            disabled={isUploading}
            className="hidden md:flex items-center gap-1.5 px-3.5 py-2 rounded-xl bg-amber-500 hover:bg-amber-600 text-white text-sm font-bold shadow-2xs transition cursor-pointer"
          >
            <Upload className="w-4 h-4" />
            <span>{isUploading ? '저장 중...' : '사진 올리기'}</span>
          </button>

          {currentUser ? (
            <button
              onClick={handleLogout}
              title="로그아웃"
              className="flex items-center gap-1.5 px-2.5 sm:px-3 py-2 rounded-xl bg-stone-100 hover:bg-stone-200 text-stone-700 text-xs font-bold transition cursor-pointer"
            >
              <LogOut className="w-4 h-4" />
              <span className="hidden sm:inline">로그아웃</span>
            </button>
          ) : (
            <button
              onClick={() => {
                setPendingTabAfterLogin(null);
                setAuthMode('login');
                setShowAuthModal(true);
              }}
              className="flex items-center gap-1 px-2.5 sm:px-3.5 py-2 rounded-xl bg-stone-900 hover:bg-stone-800 text-white text-xs sm:text-sm font-bold transition cursor-pointer"
            >
              <LogIn className="w-3.5 h-3.5 sm:w-4 sm:h-4 text-amber-400" />
              <span>로그인</span>
            </button>
          )}
        </div>
      </header>

      {/* ================= 모바일 / 좁은 창 전용 슬라이드 드로어 메뉴 ================= */}
      {isMobileDrawerOpen && (
        <div className="fixed inset-0 z-50 md:hidden flex">
          <div
            onClick={() => setIsMobileDrawerOpen(false)}
            className="fixed inset-0 bg-stone-900/50 backdrop-blur-xs transition-opacity"
          />

          <div className="relative w-72 max-w-[82vw] bg-white h-full shadow-2xl flex flex-col justify-between p-4 z-10 overflow-y-auto">
            <div className="space-y-4">
              <div className="flex items-center justify-between pb-3 border-b border-stone-100">
                <div className="flex items-center gap-2">
                  <div className="w-8 h-8 rounded-xl bg-gradient-to-br from-amber-400 to-orange-500 flex items-center justify-center text-white">
                    <GraduationCap className="w-4 h-4" />
                  </div>
                  <div>
                    <div className="font-black text-base text-stone-900">
                      Edu<span className="text-amber-500">Aid</span> 메뉴
                    </div>
                    <div className="text-[11px] text-stone-500">
                      {currentUser
                        ? `${currentUser.centerName} · ${currentUser.name} 선생님`
                        : '미리보기 체험 중'}
                    </div>
                  </div>
                </div>
                <button
                  onClick={() => setIsMobileDrawerOpen(false)}
                  className="p-2 rounded-xl bg-stone-100 text-stone-600 hover:text-stone-900 cursor-pointer"
                >
                  <X className="w-4 h-4" />
                </button>
              </div>

              <div className="space-y-1.5">
                {navItems.map((item) => {
                  const Icon = item.icon;
                  const isActive = activeTab === item.id;
                  const isLocked = item.requiresAuth && !currentUser;
                  return (
                    <button
                      key={item.id}
                      onClick={() => handleNavClick(item)}
                      className={`w-full flex items-center justify-between px-3.5 py-3 rounded-2xl transition cursor-pointer ${
                        isActive
                          ? 'bg-amber-400 text-stone-900 font-extrabold shadow-2xs'
                          : 'text-stone-700 hover:bg-amber-50 font-bold'
                      }`}
                    >
                      <div className="flex items-center gap-3 text-left">
                        <Icon className="w-5 h-5 shrink-0" />
                        <div>
                          <div className="text-sm">{item.label}</div>
                          <div className="text-[11px] font-normal opacity-80">{item.desc}</div>
                        </div>
                      </div>
                      {isLocked && (
                        <span className="px-1.5 py-0.5 rounded-md bg-stone-800 text-amber-300 text-[10px] font-bold flex items-center gap-0.5">
                          <Lock className="w-2.5 h-2.5" />
                          <span>회원</span>
                        </span>
                      )}
                    </button>
                  );
                })}
              </div>

              <div className="pt-2 border-t border-stone-100 space-y-2">
                <button
                  onClick={() => {
                    setIsMobileDrawerOpen(false);
                    fileInputRef.current?.click();
                  }}
                  className="w-full flex items-center justify-center gap-2 px-3.5 py-3 rounded-2xl bg-amber-500 text-white text-xs font-extrabold cursor-pointer"
                >
                  <Upload className="w-4 h-4" />
                  <span>사진 올리기</span>
                </button>

                <button
                  onClick={() => requireAuth(null, () => setShowGuidelineModal(true))}
                  className="w-full flex items-center justify-between px-3.5 py-3 rounded-2xl bg-amber-50 border border-amber-200 text-amber-900 text-xs font-bold cursor-pointer"
                >
                  <span className="flex items-center gap-2">
                    <BookOpen className="w-4 h-4 text-amber-600" />
                    <span>우리 원 양식 학습 ({learnedRules.length}건)</span>
                  </span>
                  {!currentUser && <Lock className="w-3.5 h-3.5 text-amber-600" />}
                </button>
              </div>
            </div>

            <div className="pt-4 border-t border-stone-100">
              {currentUser ? (
                <button
                  onClick={handleLogout}
                  className="w-full py-3 rounded-2xl bg-stone-100 hover:bg-stone-200 text-stone-700 text-xs font-bold flex items-center justify-center gap-2 cursor-pointer"
                >
                  <LogOut className="w-4 h-4" />
                  <span>로그아웃</span>
                </button>
              ) : (
                <button
                  onClick={() => {
                    setIsMobileDrawerOpen(false);
                    setAuthMode('signup');
                    setShowAuthModal(true);
                  }}
                  className="w-full py-3 rounded-2xl bg-stone-900 text-white text-xs font-bold flex items-center justify-center gap-2 cursor-pointer"
                >
                  <UserPlus className="w-4 h-4 text-amber-400" />
                  <span>무료 회원가입하고 전체 열기</span>
                </button>
              )}
            </div>
          </div>
        </div>
      )}

      {/* ================= 메인 레이아웃 ================= */}
      <div className="flex-1 flex flex-col md:flex-row w-full">
        {/* 데스크톱 전용 좌측 사이드바 */}
        <aside
          onMouseEnter={() => setIsSidebarHovered(true)}
          onMouseLeave={() => setIsSidebarHovered(false)}
          className={`hidden md:flex bg-white border-r border-amber-200/70 py-4 px-2.5 flex-col justify-between transition-all duration-300 ease-in-out shrink-0 z-20 ${
            isSidebarExpanded ? 'w-64' : 'w-[76px]'
          }`}
        >
          <div className="flex flex-col gap-2 w-full">
            {navItems.map((item) => {
              const Icon = item.icon;
              const isActive = activeTab === item.id;
              const isLocked = item.requiresAuth && !currentUser;

              return (
                <button
                  key={item.id}
                  onClick={() => handleNavClick(item)}
                  title={!isSidebarExpanded ? item.label : undefined}
                  className={`relative flex items-center gap-3.5 px-3.5 py-3 rounded-2xl transition-all cursor-pointer shrink-0 ${
                    isSidebarExpanded ? 'justify-start' : 'justify-center'
                  } ${
                    isActive
                      ? 'bg-amber-400 text-stone-900 font-extrabold shadow-2xs'
                      : 'text-stone-600 hover:bg-amber-50 font-bold'
                  }`}
                >
                  <div className="relative shrink-0">
                    <Icon className="w-5 h-5" />
                    {isLocked && !isSidebarExpanded && (
                      <span className="flex absolute -top-1.5 -right-1.5 w-3.5 h-3.5 rounded-full bg-stone-800 text-amber-400 items-center justify-center">
                        <Lock className="w-2.5 h-2.5" />
                      </span>
                    )}
                  </div>

                  <div
                    className={`flex-1 flex items-center justify-between overflow-hidden transition-all duration-200 ${
                      isSidebarExpanded ? 'opacity-100 w-auto flex' : 'opacity-0 w-0 hidden'
                    }`}
                  >
                    <div className="text-left">
                      <div className="text-sm whitespace-nowrap">{item.label}</div>
                      <div className="text-[11px] font-normal opacity-80 whitespace-nowrap">
                        {item.desc}
                      </div>
                    </div>
                    {isLocked && (
                      <span className="ml-2 px-1.5 py-0.5 rounded-md bg-stone-800 text-amber-300 text-[10px] font-bold flex items-center gap-0.5 shrink-0">
                        <Lock className="w-2.5 h-2.5" />
                        <span>회원</span>
                      </span>
                    )}
                  </div>
                </button>
              );
            })}
          </div>

          <div className="pt-4 border-t border-stone-100">
            {isSidebarExpanded ? (
              currentUser ? (
                <div
                  onClick={() => setShowGuidelineModal(true)}
                  className="bg-emerald-50/90 hover:bg-emerald-100/80 border border-emerald-200 rounded-2xl p-3.5 cursor-pointer transition"
                >
                  <div className="flex items-center gap-1.5 text-xs font-bold text-emerald-900 mb-1">
                    <Sparkles className="w-4 h-4 text-emerald-600 shrink-0" />
                    <span className="whitespace-nowrap">EduAid AI 자동 저장 중</span>
                  </div>
                  <p className="text-[11px] text-stone-600 leading-relaxed">
                    원아 수첩 기록과 양식 규칙을 실시간으로 반영해 레포트와 포트폴리오를 생성합니다.
                  </p>
                </div>
              ) : (
                <div
                  onClick={() => {
                    setAuthMode('signup');
                    setShowAuthModal(true);
                  }}
                  className="bg-amber-50 hover:bg-amber-100 border border-amber-200 rounded-2xl p-3.5 cursor-pointer transition"
                >
                  <div className="flex items-center gap-1.5 text-xs font-bold text-amber-900 mb-1">
                    <Lock className="w-4 h-4 text-amber-600 shrink-0" />
                    <span className="whitespace-nowrap">무료 회원가입하고 전체 열기</span>
                  </div>
                  <p className="text-[11px] text-stone-600 leading-relaxed">
                    로그인 시 올린 사진이 영구 보관되며 AI 레포트·포트폴리오를 쓸 수 있습니다.
                  </p>
                </div>
              )
            ) : (
              <button
                onClick={() =>
                  currentUser ? setShowGuidelineModal(true) : requireAuth(null)
                }
                title={currentUser ? 'EduAid AI 자동 저장 중' : '로그인하고 전체 기능 열기'}
                className="w-full flex items-center justify-center p-3 rounded-2xl bg-amber-50 text-amber-700 hover:bg-amber-100 transition cursor-pointer"
              >
                {currentUser ? <Sparkles className="w-5 h-5" /> : <Lock className="w-5 h-5" />}
              </button>
            )}
          </div>
        </aside>

        {/* 우측 메인 작업 화면 */}
        <main className="flex-1 p-3.5 sm:p-5 md:p-7 pb-32 md:pb-24 max-w-[1360px] mx-auto w-full">
          {/* ================= TAB 1: 사진 자동 정리 ================= */}
          {activeTab === 'photos' && (
            <div className="space-y-4 sm:space-y-6">
              {!currentUser && (
                <div className="bg-gradient-to-r from-amber-100 via-orange-50 to-amber-50 border border-amber-300 rounded-2xl sm:rounded-3xl p-3.5 sm:p-4 sm:px-6 flex flex-col sm:flex-row items-start sm:items-center justify-between gap-3">
                  <div className="flex items-start sm:items-center gap-2.5 sm:gap-3">
                    <span className="px-2 py-0.5 sm:px-2.5 sm:py-1 rounded-full bg-amber-500 text-white text-[11px] sm:text-xs font-extrabold shrink-0 mt-0.5 sm:mt-0">
                      무료 체험 중
                    </span>
                    <p className="text-xs sm:text-sm font-semibold text-stone-800 leading-relaxed">
                      회원가입 없이 <strong>AI 사진 분류와 유사 컷 묶음</strong>을 먼저 체험해 보세요! 로그인하면 올린 사진이 <strong>계정에 영구 보관</strong>됩니다.
                    </p>
                  </div>
                  <button
                    onClick={() => {
                      setAuthMode('signup');
                      setShowAuthModal(true);
                    }}
                    className="w-full sm:w-auto px-4 py-2 rounded-xl bg-stone-900 hover:bg-stone-800 text-white text-xs font-bold shrink-0 cursor-pointer text-center"
                  >
                    무료 가입하고 전체 열기 →
                  </button>
                </div>
              )}

              {/* 사진 업로드 배너 */}
              <div className="bg-white border-2 border-dashed border-amber-300 rounded-2xl sm:rounded-3xl p-4 sm:p-6 flex flex-col sm:flex-row items-start sm:items-center justify-between gap-4">
                <div className="flex items-center gap-3 sm:gap-4">
                  <div className="w-11 h-11 sm:w-12 sm:h-12 rounded-2xl bg-amber-100 text-amber-700 flex items-center justify-center shrink-0">
                    <ImageIcon className="w-5 h-5 sm:w-6 sm:h-6" />
                  </div>
                  <div>
                    <h2 className="text-sm sm:text-base font-bold text-stone-900">
                      오늘 찍은 활동 사진 올리기
                    </h2>
                    <p className="text-xs sm:text-sm text-stone-500 mt-0.5">
                      비슷한 사진은 자동으로 한 폴더에 묶어주며, 묶음 카드를 <strong>더블 클릭</strong>하거나 선택 후 <strong>[묶음 열기]</strong>로 전체 사진을 볼 수 있습니다.
                    </p>
                  </div>
                </div>
                <div className="flex items-center gap-2 w-full sm:w-auto shrink-0">
                  <button
                    onClick={() => fileInputRef.current?.click()}
                    disabled={isUploading}
                    className="w-full sm:w-auto px-5 py-2.5 rounded-xl bg-amber-500 hover:bg-amber-600 text-white text-xs sm:text-sm font-bold shadow-2xs transition cursor-pointer flex items-center justify-center gap-1.5"
                  >
                    <Upload className="w-4 h-4" />
                    <span>{isUploading ? '사진 정리 중...' : '사진 선택하여 올리기'}</span>
                  </button>
                </div>
              </div>

              <div className="bg-white rounded-2xl sm:rounded-3xl p-4 sm:p-5 border border-stone-200/80 shadow-2xs space-y-4">
                <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
                  <div className="flex items-center gap-1.5 sm:gap-2 overflow-x-auto pb-1">
                    <button
                      onClick={() => setSelectedChildFilter('all')}
                      className={`px-3.5 py-1.5 sm:px-4 sm:py-2 rounded-full text-xs sm:text-sm font-bold transition cursor-pointer shrink-0 ${
                        selectedChildFilter === 'all'
                          ? 'bg-stone-800 text-white'
                          : 'bg-stone-100 text-stone-600 hover:bg-stone-200'
                      }`}
                    >
                      전체 ({photos.length})
                    </button>
                    {children.map((child) => {
                      const count = photos.filter((p) => p.childIds.includes(child.id)).length;
                      const isSelected = selectedChildFilter === child.id;
                      return (
                        <button
                          key={child.id}
                          onClick={() => setSelectedChildFilter(child.id)}
                          className={`flex items-center gap-1.5 px-3 py-1.5 rounded-full text-xs sm:text-sm font-bold border transition cursor-pointer shrink-0 ${
                            isSelected
                              ? 'bg-amber-400 border-amber-500 text-stone-900 shadow-2xs'
                              : 'bg-white border-stone-200 text-stone-700 hover:bg-amber-50'
                          }`}
                        >
                          {child.photoUrl ? (
                            <img
                              src={child.photoUrl}
                              alt={child.name}
                              className="w-5 h-5 rounded-full object-cover"
                            />
                          ) : (
                            <span>{child.avatar}</span>
                          )}
                          <span>{child.name}</span>
                          <span className="text-[11px] opacity-75">({count})</span>
                        </button>
                      );
                    })}
                  </div>

                  <button
                    onClick={() => setOnlyBestCut(!onlyBestCut)}
                    className={`self-start sm:self-auto flex items-center gap-1.5 px-3 py-1.5 sm:px-3.5 sm:py-2 rounded-xl text-xs font-bold border transition cursor-pointer shrink-0 ${
                      onlyBestCut
                        ? 'bg-emerald-50 border-emerald-300 text-emerald-800'
                        : 'bg-stone-50 border-stone-200 text-stone-600'
                    }`}
                  >
                    <Sparkles className="w-3.5 h-3.5 text-emerald-600" />
                    <span>AI 추천 베스트컷만 보기</span>
                  </button>
                </div>

                {filteredPhotos.length === 0 ? (
                  <div className="py-14 text-center space-y-3 bg-stone-50 rounded-2xl px-4">
                    <div className="w-12 h-12 rounded-2xl bg-amber-100 text-amber-600 flex items-center justify-center mx-auto">
                      <Camera className="w-6 h-6" />
                    </div>
                    <p className="text-sm font-bold text-stone-700">
                      아직 올라온 활동 사진이 없습니다.
                    </p>
                    <p className="text-xs text-stone-500 max-w-md mx-auto leading-relaxed">
                      위의 <strong>[사진 선택하여 올리기]</strong> 버튼을 눌러 오늘 촬영한 아이들 사진을 한 번에 올려보세요. 비슷한 사진은 자동으로 묶어드립니다.
                    </p>
                  </div>
                ) : (
                  <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-3.5 sm:gap-4 pt-1">
                    {filteredPhotos.map((photo) => {
                      const isChecked = selectedPhotoIds.includes(photo.id);
                      const isCloudSaved = photo.id.startsWith('up_');
                      const groupCount = photo.groupedItems?.length || photo.similarCount || 1;
                      const isFolderBundle = groupCount > 1;

                      return (
                        <div
                          key={photo.id}
                          onClick={() => togglePhotoSelect(photo.id)}
                          onDoubleClick={() => openSingleFolderCard(photo)}
                          title="클릭: 선택 / 더블 클릭: 사진 폴더 열기"
                          className={`group relative rounded-2xl overflow-hidden border-2 transition cursor-pointer bg-stone-50 select-none ${
                            isChecked
                              ? 'border-amber-500 ring-2 ring-amber-300'
                              : 'border-transparent hover:border-amber-300'
                          }`}
                        >
                          <div className="aspect-[4/3] overflow-hidden relative">
                            <img
                              src={photo.url}
                              alt={photo.title}
                              className="w-full h-full object-cover group-hover:scale-105 transition duration-300"
                            />
                            <div
                              className={`absolute top-2.5 left-2.5 w-7 h-7 rounded-full flex items-center justify-center border-2 transition ${
                                isChecked
                                  ? 'bg-amber-500 border-amber-500 text-white'
                                  : 'bg-white/85 border-stone-300 text-transparent'
                              }`}
                            >
                              <Check className="w-4 h-4 stroke-[3]" />
                            </div>

                            {isFolderBundle ? (
                              <button
                                type="button"
                                onClick={(e) => {
                                  e.stopPropagation();
                                  openSingleFolderCard(photo);
                                }}
                                className="absolute top-2.5 right-2.5 px-2.5 py-1 rounded-full bg-stone-900/85 hover:bg-amber-500 text-white text-[11px] font-bold flex items-center gap-1 backdrop-blur-xs shadow-xs cursor-pointer transition"
                              >
                                <Layers className="w-3.5 h-3.5 text-amber-300" />
                                <span>유사 {groupCount}장 폴더</span>
                              </button>
                            ) : (
                              isCloudSaved && (
                                <div className="absolute top-2.5 right-2.5 px-2 py-0.5 rounded-full bg-emerald-600/90 text-white text-[10px] font-bold flex items-center gap-1 backdrop-blur-xs">
                                  <CloudCheck className="w-3 h-3" />
                                  <span>보관됨</span>
                                </div>
                              )
                            )}

                            {photo.isBest && (
                              <div className="absolute bottom-2.5 left-2.5 px-2 py-0.5 rounded-md bg-emerald-500 text-white text-[10px] font-bold shadow-2xs">
                                AI 베스트 컷
                              </div>
                            )}

                            <button
                              onClick={(e) => handleDeleteSinglePhoto(e, photo)}
                              title="이 사진 삭제"
                              className="absolute bottom-2.5 right-2.5 p-2 rounded-full bg-white/90 hover:bg-rose-500 text-stone-600 hover:text-white shadow-sm opacity-95 sm:opacity-0 sm:group-hover:opacity-100 transition cursor-pointer"
                            >
                              <Trash2 className="w-3.5 h-3.5" />
                            </button>
                          </div>

                          <div className="p-3 sm:p-3.5 bg-white">
                            <div className="flex items-center justify-between mb-1">
                              <span className="text-[11px] sm:text-xs font-semibold text-amber-700 truncate">
                                {photo.activity}
                              </span>
                              <span className="text-[10px] sm:text-[11px] text-stone-400 shrink-0">
                                {photo.date}
                              </span>
                            </div>
                            <h3 className="font-bold text-sm text-stone-800 mb-2 truncate">
                              {photo.title}
                            </h3>
                            <div className="flex flex-wrap gap-1.5">
                              {photo.childIds.length === 0 ? (
                                <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded-md text-[11px] font-medium bg-stone-100 text-stone-500">
                                  원아 수첩 등록 후 자동 분류
                                </span>
                              ) : (
                                photo.childIds.map((cid) => {
                                  const c = children.find((item) => item.id === cid);
                                  if (!c) return null;
                                  return (
                                    <span
                                      key={cid}
                                      className={`inline-flex items-center gap-1 px-2 py-0.5 rounded-md text-[11px] font-semibold border ${c.color}`}
                                    >
                                      {c.photoUrl ? (
                                        <img
                                          src={c.photoUrl}
                                          alt={c.name}
                                          className="w-3.5 h-3.5 rounded-full object-cover"
                                        />
                                      ) : (
                                        <span>{c.avatar}</span>
                                      )}
                                      <span>{c.name}</span>
                                    </span>
                                  );
                                })
                              )}
                            </div>
                          </div>
                        </div>
                      );
                    })}
                  </div>
                )}
              </div>

              {/* 선택된 사진 하단 플로팅 바 */}
              {selectedPhotoIds.length > 0 && (
                <div className="fixed bottom-20 md:bottom-6 left-1/2 -translate-x-1/2 z-40 bg-stone-900 text-white px-3.5 py-2.5 sm:px-5 sm:py-3.5 rounded-2xl shadow-xl flex flex-wrap items-center justify-center gap-1.5 sm:gap-2.5 border border-stone-700 w-[94vw] sm:w-auto max-w-2xl">
                  <span className="text-xs font-bold text-amber-300 mr-1">
                    {selectedPhotoIds.length}개 선택
                  </span>
                  <button
                    onClick={handleOpenSelectedFolder}
                    className="flex items-center gap-1 px-2.5 py-1.5 sm:px-3.5 sm:py-2 rounded-xl bg-white hover:bg-stone-100 text-stone-900 text-[11px] sm:text-xs font-extrabold transition cursor-pointer"
                  >
                    <FolderOpen className="w-3.5 h-3.5 text-amber-600" />
                    <span>묶음 열기</span>
                  </button>
                  <button
                    onClick={handleSaveSelectedToAlbum}
                    className="flex items-center gap-1 px-2.5 py-1.5 sm:px-3.5 sm:py-2 rounded-xl bg-emerald-500 hover:bg-emerald-400 text-stone-950 text-[11px] sm:text-xs font-extrabold transition cursor-pointer"
                  >
                    <Album className="w-3.5 h-3.5" />
                    <span>앨범 저장</span>
                  </button>
                  <button
                    onClick={() => sendSelectedToService('report')}
                    className="flex items-center gap-1 px-2.5 py-1.5 sm:px-3.5 sm:py-2 rounded-xl bg-amber-400 hover:bg-amber-300 text-stone-900 text-[11px] sm:text-xs font-extrabold transition cursor-pointer"
                  >
                    <FileText className="w-3.5 h-3.5" />
                    <span>레포트</span>
                  </button>
                  <button
                    onClick={() => sendSelectedToService('portfolio')}
                    className="flex items-center gap-1 px-2.5 py-1.5 sm:px-3.5 sm:py-2 rounded-xl bg-sky-400 hover:bg-sky-300 text-stone-950 text-[11px] sm:text-xs font-extrabold transition cursor-pointer"
                  >
                    <LayoutGrid className="w-3.5 h-3.5" />
                    <span>포트폴리오</span>
                  </button>
                  <button
                    onClick={handleDeleteSelectedPhotos}
                    className="flex items-center gap-1 px-2.5 py-1.5 sm:px-3 sm:py-2 rounded-xl bg-rose-600/90 hover:bg-rose-600 text-white text-[11px] sm:text-xs font-bold transition cursor-pointer"
                  >
                    <Trash2 className="w-3.5 h-3.5" />
                    <span>삭제</span>
                  </button>
                  <button
                    onClick={() => setSelectedPhotoIds([])}
                    className="text-[11px] text-stone-400 hover:text-white cursor-pointer px-1"
                  >
                    해제
                  </button>
                </div>
              )}
            </div>
          )}

          {/* ================= TAB 2: 우리 반 원아 수첩 ================= */}
          {activeTab === 'children' && currentUser && (
            <div className="grid grid-cols-1 lg:grid-cols-12 gap-4 sm:gap-6">
              <div className="lg:col-span-4 bg-white rounded-2xl sm:rounded-3xl p-4 sm:p-5 border border-stone-200/80 space-y-3 h-fit">
                <div className="flex items-center justify-between mb-1">
                  <h2 className="text-sm sm:text-base font-extrabold text-stone-900">
                    {currentUser.centerName} 원아 ({children.length}명)
                  </h2>
                  <button
                    onClick={() => {
                      setNewChildName('');
                      setNewChildAge('');
                      setNewChildPhotoFile(null);
                      setNewChildPhotoPreview('');
                      setShowAddChildModal(true);
                    }}
                    className="flex items-center gap-1 px-3 py-1.5 rounded-xl bg-amber-500 hover:bg-amber-600 text-white text-xs font-bold transition cursor-pointer"
                  >
                    <Plus className="w-3.5 h-3.5" />
                    <span>원아 등록</span>
                  </button>
                </div>

                {children.length === 0 ? (
                  <div className="py-8 text-center space-y-2 bg-stone-50 rounded-2xl p-4">
                    <p className="text-xs font-bold text-stone-600">등록된 원아가 없습니다.</p>
                    <p className="text-[11px] text-stone-400">
                      오른쪽 위 [원아 등록] 버튼으로 우리 반 아이들을 등록해 주세요.
                    </p>
                  </div>
                ) : (
                  <div className="flex lg:flex-col gap-2 overflow-x-auto pb-1 lg:pb-0">
                    {children.map((child) => {
                      const isSelected = child.id === activeChild?.id;
                      return (
                        <button
                          key={child.id}
                          onClick={() => setActiveChildId(child.id)}
                          className={`flex items-center justify-between p-2.5 sm:p-3.5 rounded-2xl border text-left transition cursor-pointer shrink-0 lg:w-full ${
                            isSelected
                              ? 'bg-amber-50 border-amber-400 shadow-2xs'
                              : 'bg-white border-stone-200 hover:bg-stone-50'
                          }`}
                        >
                          <div className="flex items-center gap-2.5 sm:gap-3">
                            {renderChildAvatar(child, 'w-10 h-10 sm:w-11 sm:h-11 text-xl sm:text-2xl')}
                            <div>
                              <div className="flex items-center gap-1.5">
                                <span className="font-bold text-stone-900 text-xs sm:text-sm whitespace-nowrap">
                                  {child.name}
                                </span>
                                {child.photoUrl && (
                                  <span
                                    title="기준 사진 등록됨"
                                    className="w-2 h-2 rounded-full bg-emerald-500 shrink-0"
                                  />
                                )}
                              </div>
                              <div className="text-[11px] text-stone-500 hidden sm:block">
                                {child.age}
                              </div>
                            </div>
                          </div>
                          <span className="ml-2 text-[11px] font-semibold px-2 py-0.5 rounded-lg bg-stone-100 text-stone-600 shrink-0">
                            기록 {child.notes.length}건
                          </span>
                        </button>
                      );
                    })}
                  </div>
                )}
              </div>

              <div className="lg:col-span-8 bg-white rounded-2xl sm:rounded-3xl p-4 sm:p-6 border border-stone-200/80 space-y-5 sm:space-y-6">
                {!activeChild ? (
                  <div className="py-16 text-center space-y-3">
                    <div className="w-12 h-12 rounded-2xl bg-amber-100 text-amber-600 flex items-center justify-center mx-auto">
                      <Users className="w-6 h-6" />
                    </div>
                    <h3 className="text-base font-extrabold text-stone-900">
                      우리 반 첫 원아를 등록해 보세요
                    </h3>
                    <p className="text-xs sm:text-sm text-stone-500 max-w-md mx-auto">
                      원아 이름과 기준 얼굴 사진을 등록하면 사진 자동 분류와 AI 레포트 작성이 바로 시작됩니다.
                    </p>
                    <button
                      onClick={() => setShowAddChildModal(true)}
                      className="px-5 py-2.5 rounded-xl bg-amber-500 hover:bg-amber-600 text-white text-xs sm:text-sm font-bold cursor-pointer"
                    >
                      + 첫 원아 등록하기
                    </button>
                  </div>
                ) : (
                  <>
                    <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4 pb-4 border-b border-stone-100">
                      <div className="flex items-center gap-3 sm:gap-4">
                        <div className="relative group">
                          {renderChildAvatar(
                            activeChild,
                            'w-14 h-14 sm:w-16 sm:h-16 text-3xl sm:text-4xl'
                          )}
                          <input
                            ref={childAvatarInputRef}
                            type="file"
                            accept="image/*"
                            onChange={handleUpdateActiveChildPhoto}
                            className="hidden"
                          />
                          <button
                            onClick={() => childAvatarInputRef.current?.click()}
                            title="기준 얼굴 사진 등록 및 변경"
                            className="mt-1.5 w-full px-2 py-1 rounded-lg bg-stone-900 hover:bg-stone-800 text-white text-[10px] font-bold flex items-center justify-center gap-1 cursor-pointer"
                          >
                            <Camera className="w-3 h-3 text-amber-400" />
                            <span>{activeChild.photoUrl ? '사진 변경' : '사진 등록'}</span>
                          </button>
                        </div>
                        <div>
                          <div className="flex items-center gap-2 flex-wrap">
                            <h2 className="text-lg sm:text-xl font-extrabold text-stone-900">
                              {activeChild.name}
                            </h2>
                            <span className="text-[11px] font-bold px-2 py-0.5 rounded-full bg-emerald-100 text-emerald-800">
                              {activeChild.photoUrl ? '기준 사진 등록됨' : '자동 저장됨'}
                            </span>
                          </div>
                          <p className="text-xs sm:text-sm text-stone-500 mt-0.5">
                            기준 얼굴 사진을 등록하면 새로 올리는 활동 사진과 비교하여 자동으로 분류합니다.
                          </p>
                        </div>
                      </div>

                      <div className="flex items-center gap-2">
                        <button
                          onClick={() => {
                            setSelectedChildFilter(activeChild.id);
                            setActiveTab('photos');
                            showToast(`${activeChild.name} 원아의 사진만 모아서 보여드립니다.`);
                          }}
                          className="flex-1 sm:flex-initial flex items-center justify-center gap-1.5 px-3.5 py-2.5 rounded-xl bg-stone-100 hover:bg-stone-200 text-stone-800 text-xs sm:text-sm font-bold transition cursor-pointer"
                        >
                          <Search className="w-4 h-4 text-amber-600" />
                          <span>사진 찾기</span>
                        </button>
                        <button
                          onClick={() => {
                            setRepChildId(activeChild.id);
                            setActiveTab('report');
                          }}
                          className="flex-1 sm:flex-initial flex items-center justify-center gap-1.5 px-3.5 py-2.5 rounded-xl bg-amber-500 hover:bg-amber-600 text-white text-xs sm:text-sm font-bold shadow-2xs transition cursor-pointer"
                        >
                          <FileText className="w-4 h-4" />
                          <span>레포트 쓰기 →</span>
                        </button>
                      </div>
                    </div>

                    <div className="bg-[#FDFBF7] border border-amber-200/80 rounded-2xl p-4 space-y-3">
                      <div className="flex items-center justify-between">
                        <div className="flex items-center gap-1.5 text-xs sm:text-sm font-extrabold text-stone-900">
                          <UserCheck className="w-4 h-4 text-amber-600" />
                          <span>기준 얼굴 사진 vs 분류된 활동 사진 비교</span>
                        </div>
                        <button
                          onClick={() => childAvatarInputRef.current?.click()}
                          className="text-xs font-bold text-amber-700 hover:underline cursor-pointer"
                        >
                          {activeChild.photoUrl ? '기준 사진 다시 올리기' : '+ 기준 사진 먼저 올리기'}
                        </button>
                      </div>

                      <div className="grid grid-cols-1 sm:grid-cols-12 gap-3 items-center">
                        <div className="sm:col-span-4 bg-white rounded-xl p-2.5 border border-stone-200 text-center">
                          <div className="text-[11px] font-bold text-stone-500 mb-1.5">
                            등록된 기준 얼굴 사진
                          </div>
                          {activeChild.photoUrl ? (
                            <img
                              src={activeChild.photoUrl}
                              alt={`${activeChild.name} 기준 사진`}
                              className="w-full aspect-square object-cover rounded-lg"
                            />
                          ) : (
                            <div
                              onClick={() => childAvatarInputRef.current?.click()}
                              className="w-full aspect-square rounded-lg border-2 border-dashed border-amber-300 bg-amber-50/50 flex flex-col items-center justify-center gap-1.5 cursor-pointer hover:bg-amber-100/60 transition p-3"
                            >
                              <Camera className="w-6 h-6 text-amber-600" />
                              <span className="text-xs font-bold text-amber-900">
                                아이 얼굴 사진 올리기
                              </span>
                              <span className="text-[10px] text-stone-500">
                                등록 시 사진 자동 분류에 활용
                              </span>
                            </div>
                          )}
                        </div>

                        <div className="sm:col-span-8 bg-white rounded-xl p-2.5 border border-stone-200">
                          <div className="flex items-center justify-between mb-1.5">
                            <span className="text-[11px] font-bold text-stone-500">
                              현재 분류된 {activeChild.name} 활동 사진 ({activeChildMatchedPhotos.length}건)
                            </span>
                            <span className="text-[10px] text-emerald-700 font-bold">
                              비교 매칭 완료
                            </span>
                          </div>
                          {activeChildMatchedPhotos.length === 0 ? (
                            <div className="py-8 text-center text-xs text-stone-400">
                              아직 분류된 활동 사진이 없습니다.
                            </div>
                          ) : (
                            <div className="grid grid-cols-3 gap-2">
                              {activeChildMatchedPhotos.slice(0, 3).map((p) => (
                                <div
                                  key={p.id}
                                  onDoubleClick={() => openSingleFolderCard(p)}
                                  className="aspect-square rounded-lg overflow-hidden relative border border-stone-100 cursor-pointer"
                                >
                                  <img
                                    src={p.url}
                                    alt={p.title}
                                    className="w-full h-full object-cover"
                                  />
                                </div>
                              ))}
                            </div>
                          )}
                        </div>
                      </div>
                    </div>

                    <div>
                      <h3 className="text-xs sm:text-sm font-bold text-stone-800 mb-2">
                        성격 및 놀이 특성 키워드 (AI 레포트 반영)
                      </h3>
                      <div className="flex flex-wrap gap-1.5 sm:gap-2 mb-3">
                        {activeChild.tags.map((tag, i) => (
                          <span
                            key={i}
                            className="inline-flex items-center gap-1 px-2.5 py-1 rounded-xl bg-amber-50 border border-amber-200 text-amber-900 text-xs font-bold"
                          >
                            <span>{tag}</span>
                            <button
                              onClick={async () => {
                                pushUndoSnapshot('성향 태그 삭제');
                                let targetUpdated = null;
                                setChildren((prev) =>
                                  prev.map((c) => {
                                    if (c.id === activeChild.id) {
                                      targetUpdated = {
                                        ...c,
                                        tags: c.tags.filter((_, idx) => idx !== i),
                                      };
                                      return targetUpdated;
                                    }
                                    return c;
                                  })
                                );
                                if (targetUpdated) await syncChildToDb(targetUpdated);
                                showToast('태그가 삭제되었습니다.', true);
                              }}
                              className="text-amber-500 hover:text-amber-800 cursor-pointer"
                            >
                              <X className="w-3.5 h-3.5" />
                            </button>
                          </span>
                        ))}
                      </div>
                      <div className="flex gap-2">
                        <input
                          type="text"
                          value={newTagInput}
                          onChange={(e) => setNewTagInput(e.target.value)}
                          onKeyDown={(e) => e.key === 'Enter' && handleAddTag()}
                          placeholder="예: #호기심많음"
                          className="flex-1 min-w-0 px-3.5 py-2 rounded-xl border border-stone-200 text-xs sm:text-sm focus:outline-none focus:border-amber-400"
                        />
                        <button
                          onClick={handleAddTag}
                          className="px-4 py-2 rounded-xl bg-stone-800 text-white text-xs font-bold hover:bg-stone-700 cursor-pointer shrink-0"
                        >
                          추가
                        </button>
                      </div>
                    </div>

                    <div>
                      <h3 className="text-xs sm:text-sm font-bold text-stone-800 mb-2">
                        누적 관찰 메모장
                      </h3>
                      <div className="flex flex-col sm:flex-row gap-2 mb-4">
                        <input
                          type="text"
                          value={newNoteInput}
                          onChange={(e) => setNewNoteInput(e.target.value)}
                          onKeyDown={(e) => e.key === 'Enter' && handleAddNote()}
                          placeholder={`${activeChild.name}의 오늘 특이사항이나 칭찬할 행동을 적어두세요...`}
                          className="flex-1 min-w-0 px-3.5 py-2.5 rounded-xl border border-stone-200 text-xs sm:text-sm focus:outline-none focus:border-amber-400"
                        />
                        <button
                          onClick={handleAddNote}
                          className="px-5 py-2.5 rounded-xl bg-amber-500 hover:bg-amber-600 text-white text-xs sm:text-sm font-bold shrink-0 cursor-pointer"
                        >
                          메모 저장
                        </button>
                      </div>

                      <div className="space-y-2.5">
                        {activeChild.notes.length === 0 ? (
                          <p className="text-xs sm:text-sm text-stone-400 py-4 text-center bg-stone-50 rounded-2xl">
                            아직 기록된 관찰 메모가 없습니다.
                          </p>
                        ) : (
                          activeChild.notes.map((note) => (
                            <div
                              key={note.id}
                              className="p-3.5 rounded-2xl bg-[#FDFBF7] border border-amber-200/60 flex items-start justify-between gap-3"
                            >
                              <div>
                                <span className="text-[11px] font-bold text-amber-700 block mb-1">
                                  {note.date} 관찰 기록
                                </span>
                                <p className="text-xs sm:text-sm text-stone-700 leading-relaxed">
                                  {note.text}
                                </p>
                              </div>
                              <button
                                onClick={async () => {
                                  pushUndoSnapshot('관찰 메모 삭제');
                                  let targetUpdated = null;
                                  setChildren((prev) =>
                                    prev.map((c) => {
                                      if (c.id === activeChild.id) {
                                        targetUpdated = {
                                          ...c,
                                          notes: c.notes.filter((n) => n.id !== note.id),
                                        };
                                        return targetUpdated;
                                      }
                                      return c;
                                    })
                                  );
                                  if (targetUpdated) await syncChildToDb(targetUpdated);
                                  showToast('관찰 메모가 삭제되었습니다.', true);
                                }}
                                className="text-stone-400 hover:text-rose-500 cursor-pointer shrink-0"
                              >
                                <Trash2 className="w-4 h-4" />
                              </button>
                            </div>
                          ))
                        )}
                      </div>
                    </div>
                  </>
                )}
              </div>
            </div>
          )}

          {/* ================= TAB 3: AI 레포트 카드 ================= */}
          {activeTab === 'report' && currentUser && (
            <div className="grid grid-cols-1 lg:grid-cols-12 gap-4 sm:gap-6">
              <div className="lg:col-span-5 bg-white rounded-2xl sm:rounded-3xl p-4 sm:p-6 border border-stone-200/80 space-y-4 sm:space-y-5 h-fit">
                <div className="flex items-center justify-between gap-2">
                  <div className="flex items-center gap-2">
                    <FileText className="w-5 h-5 text-amber-500 shrink-0" />
                    <h2 className="text-sm sm:text-base font-extrabold text-stone-900">
                      AI 레포트 카드 생성기
                    </h2>
                  </div>
                  <button
                    onClick={() => setShowGuidelineModal(true)}
                    className="text-[11px] sm:text-xs font-bold text-emerald-700 bg-emerald-50 hover:bg-emerald-100 px-2.5 py-1 rounded-lg cursor-pointer transition shrink-0"
                  >
                    규칙 {learnedRules.length}건 ✎
                  </button>
                </div>

                <div>
                  <label className="block text-xs font-bold text-stone-600 mb-2">
                    대상 원아 선택 (원아 수첩 자동 연동)
                  </label>
                  {children.length === 0 ? (
                    <button
                      onClick={() => setActiveTab('children')}
                      className="w-full py-3 rounded-xl border border-dashed border-amber-300 bg-amber-50 text-amber-900 text-xs font-bold cursor-pointer"
                    >
                      + 먼저 [우리 반 원아 수첩]에서 원아를 등록해 주세요
                    </button>
                  ) : (
                    <>
                      <div className="grid grid-cols-2 gap-2">
                        {children.map((c) => (
                          <button
                            key={c.id}
                            onClick={() => setRepChildId(c.id)}
                            className={`flex items-center gap-2 p-2.5 rounded-xl border text-xs sm:text-sm font-bold transition cursor-pointer ${
                              repChild?.id === c.id
                                ? 'bg-amber-100 border-amber-400 text-stone-900'
                                : 'bg-white border-stone-200 text-stone-600 hover:bg-stone-50'
                            }`}
                          >
                            {c.photoUrl ? (
                              <img
                                src={c.photoUrl}
                                alt={c.name}
                                className="w-5 h-5 rounded-full object-cover shrink-0"
                              />
                            ) : (
                              <span>{c.avatar}</span>
                            )}
                            <span className="truncate">{c.name}</span>
                          </button>
                        ))}
                      </div>
                      {repChild && (
                        <div className="mt-2 p-2.5 rounded-xl bg-amber-50/70 text-[11px] sm:text-xs text-amber-900">
                          <strong>등록된 아이 특성:</strong>{' '}
                          {repChild.tags.length > 0 ? repChild.tags.join(' ') : '없음'} (메모{' '}
                          {repChild.notes.length}건)
                        </div>
                      )}
                    </>
                  )}
                </div>

                <div>
                  <label className="block text-xs font-bold text-stone-600 mb-1.5">
                    활동명 / 관찰 주제
                  </label>
                  <input
                    type="text"
                    value={repTitle}
                    onChange={(e) => setRepTitle(e.target.value)}
                    placeholder="예: 블록 쌓기 협동 놀이"
                    className="w-full px-3.5 py-2.5 rounded-xl border border-stone-200 text-xs sm:text-sm focus:outline-none focus:border-amber-400"
                  />
                </div>

                <div>
                  <label className="block text-xs font-bold text-stone-600 mb-1.5">
                    핵심 행동 팩트 입력
                  </label>
                  <textarea
                    rows={4}
                    value={repFact}
                    onChange={(e) => setRepFact(e.target.value)}
                    placeholder="아이가 오늘 보여준 구체적인 행동이나 말을 간단히 적어주세요."
                    className="w-full p-3.5 rounded-xl border border-stone-200 text-xs sm:text-sm leading-relaxed focus:outline-none focus:border-amber-400"
                  />
                </div>

                <div>
                  <label className="block text-xs font-bold text-stone-600 mb-1.5">
                    레포트 문체 스타일
                  </label>
                  <div className="grid grid-cols-3 gap-1.5 sm:gap-2">
                    {[
                      { id: 'warm', label: '따뜻한 학부모용' },
                      { id: 'objective', label: '관찰일지 평가용' },
                      { id: 'concise', label: '알림장 핵심요약' },
                    ].map((t) => (
                      <button
                        key={t.id}
                        onClick={() => setRepTone(t.id)}
                        className={`py-2 px-1.5 rounded-xl text-[11px] sm:text-xs font-bold border transition cursor-pointer ${
                          repTone === t.id
                            ? 'bg-stone-800 text-white border-stone-800'
                            : 'bg-stone-50 text-stone-600 border-stone-200 hover:bg-stone-100'
                        }`}
                      >
                        {t.label}
                      </button>
                    ))}
                  </div>
                </div>

                <button
                  onClick={() => handleGenerateReport('')}
                  disabled={isGeneratingRep}
                  className="w-full py-3.5 rounded-2xl bg-amber-500 hover:bg-amber-600 disabled:bg-amber-300 text-white font-extrabold text-sm shadow-2xs flex items-center justify-center gap-2 transition cursor-pointer"
                >
                  <Sparkles className="w-4 h-4" />
                  <span>
                    {isGeneratingRep ? 'EduAid AI 작성 중...' : 'AI 레포트 카드 자동 생성'}
                  </span>
                </button>
              </div>

              <div className="lg:col-span-7 space-y-4 sm:space-y-5">
                <div className="bg-white rounded-2xl sm:rounded-3xl p-4 sm:p-6 border border-stone-200/80 space-y-4">
                  <div className="flex flex-wrap items-center justify-between gap-2">
                    <h2 className="text-sm sm:text-base font-extrabold text-stone-900">
                      생성된 레포트 카드 (직접 수정 가능)
                    </h2>
                    <div className="flex items-center gap-2">
                      <button
                        onClick={() => {
                          if (!repResult) return;
                          navigator.clipboard.writeText(repResult);
                          showToast('알림장에 붙여넣을 수 있도록 텍스트가 복사되었습니다!');
                        }}
                        className="flex items-center gap-1 px-3 py-1.5 rounded-xl bg-stone-100 hover:bg-stone-200 text-stone-700 text-xs font-bold cursor-pointer"
                      >
                        <Copy className="w-3.5 h-3.5" />
                        <span>복사</span>
                      </button>
                      <button
                        onClick={handleSaveReportToArchive}
                        className="flex items-center gap-1 px-3 py-1.5 rounded-xl bg-emerald-600 hover:bg-emerald-700 text-white text-xs font-bold cursor-pointer"
                      >
                        <CheckCircle2 className="w-3.5 h-3.5" />
                        <span>보관함 저장</span>
                      </button>
                    </div>
                  </div>

                  <textarea
                    rows={8}
                    value={repResult}
                    onChange={(e) => setRepResult(e.target.value)}
                    placeholder="왼쪽에서 [AI 레포트 카드 자동 생성] 버튼을 누르면 원아 특성과 양식 규칙을 반영한 초안이 완성됩니다."
                    className="w-full p-3.5 sm:p-4 rounded-2xl bg-[#FDFBF7] border border-amber-200 text-xs sm:text-sm text-stone-800 leading-relaxed focus:outline-none focus:border-amber-400"
                  />

                  <div className="bg-amber-50/80 border border-amber-200 rounded-2xl p-3.5 sm:p-4 space-y-2.5">
                    <div className="flex flex-wrap items-center justify-between gap-2">
                      <span className="text-xs font-extrabold text-amber-900 flex items-center gap-1.5">
                        <Wand2 className="w-3.5 h-3.5 text-amber-600" />
                        <span>AI에게 바로 피드백하여 다듬기</span>
                      </span>
                      <div className="flex flex-wrap gap-1.5">
                        {['더 따뜻하게', '핵심만 짧게', '사회성 강조'].map((chip) => (
                          <button
                            key={chip}
                            disabled={isGeneratingRep}
                            onClick={() => handleGenerateReport(chip)}
                            className="px-2.5 py-1 rounded-lg bg-white hover:bg-amber-100 border border-amber-200 text-[11px] font-bold text-amber-900 cursor-pointer"
                          >
                            + {chip}
                          </button>
                        ))}
                      </div>
                    </div>
                    <div className="flex flex-col sm:flex-row gap-2">
                      <input
                        type="text"
                        value={repFeedback}
                        onChange={(e) => setRepFeedback(e.target.value)}
                        onKeyDown={(e) =>
                          e.key === 'Enter' && repFeedback.trim() && handleGenerateReport(repFeedback)
                        }
                        placeholder="예: 친구와 양보한 부분을 조금 더 칭찬해 줘"
                        className="flex-1 min-w-0 px-3.5 py-2.5 rounded-xl bg-white border border-amber-200 text-xs sm:text-sm focus:outline-none focus:border-amber-500"
                      />
                      <button
                        onClick={() => repFeedback.trim() && handleGenerateReport(repFeedback)}
                        disabled={isGeneratingRep || !repFeedback.trim()}
                        className="px-4 py-2.5 rounded-xl bg-stone-900 hover:bg-stone-800 disabled:bg-stone-300 text-white text-xs font-bold flex items-center justify-center gap-1.5 shrink-0 cursor-pointer"
                      >
                        <Send className="w-3.5 h-3.5" />
                        <span>{isGeneratingRep ? '수정 중...' : '피드백 반영'}</span>
                      </button>
                    </div>
                  </div>
                </div>
              </div>
            </div>
          )}

          {/* ================= TAB 4: AI 포트폴리오 ================= */}
          {activeTab === 'portfolio' && currentUser && (
            <div className="grid grid-cols-1 lg:grid-cols-12 gap-4 sm:gap-6">
              <div className="lg:col-span-5 bg-white rounded-2xl sm:rounded-3xl p-4 sm:p-6 border border-stone-200/80 space-y-4 sm:space-y-5 h-fit">
                <div className="flex items-center gap-2">
                  <LayoutGrid className="w-5 h-5 text-sky-500" />
                  <h2 className="text-sm sm:text-base font-extrabold text-stone-900">
                    AI 활동 포트폴리오 제작기
                  </h2>
                </div>

                <div>
                  <label className="block text-xs font-bold text-stone-600 mb-2">
                    대상 원아 선택
                  </label>
                  {children.length === 0 ? (
                    <button
                      onClick={() => setActiveTab('children')}
                      className="w-full py-3 rounded-xl border border-dashed border-sky-300 bg-sky-50 text-sky-900 text-xs font-bold cursor-pointer"
                    >
                      + 먼저 [우리 반 원아 수첩]에서 원아를 등록해 주세요
                    </button>
                  ) : (
                    <div className="grid grid-cols-2 gap-2">
                      {children.map((c) => (
                        <button
                          key={c.id}
                          onClick={() => {
                            setPortChildId(c.id);
                            const matchedPhoto = photos.find((p) => p.childIds.includes(c.id));
                            if (matchedPhoto) setPortPhotoUrl(matchedPhoto.url);
                          }}
                          className={`flex items-center gap-2 p-2.5 rounded-xl border text-xs sm:text-sm font-bold transition cursor-pointer ${
                            portChild?.id === c.id
                              ? 'bg-sky-100 border-sky-400 text-stone-900'
                              : 'bg-white border-stone-200 text-stone-600 hover:bg-stone-50'
                          }`}
                        >
                          {c.photoUrl ? (
                            <img
                              src={c.photoUrl}
                              alt={c.name}
                              className="w-5 h-5 rounded-full object-cover shrink-0"
                            />
                          ) : (
                            <span>{c.avatar}</span>
                          )}
                          <span className="truncate">{c.name}</span>
                        </button>
                      ))}
                    </div>
                  )}
                </div>

                <div>
                  <label className="block text-xs font-bold text-stone-600 mb-1.5">
                    포트폴리오 대표 사진 선택
                  </label>
                  {photos.length === 0 ? (
                    <div className="p-3 rounded-xl bg-stone-50 text-xs text-stone-400 text-center">
                      [사진 자동 정리]에서 활동 사진을 먼저 올려주세요.
                    </div>
                  ) : (
                    <div className="grid grid-cols-4 gap-2 max-h-36 overflow-y-auto pr-1">
                      {photos
                        .flatMap((p) => p.groupedItems || [p])
                        .slice(0, 12)
                        .map((p) => (
                          <button
                            key={p.id}
                            onClick={() => setPortPhotoUrl(p.url)}
                            className={`aspect-square rounded-xl overflow-hidden border-2 transition cursor-pointer ${
                              portPhotoUrl === p.url
                                ? 'border-sky-500 ring-2 ring-sky-200'
                                : 'border-transparent'
                            }`}
                          >
                            <img src={p.url} alt={p.title} className="w-full h-full object-cover" />
                          </button>
                        ))}
                    </div>
                  )}
                </div>

                <div>
                  <label className="block text-xs font-bold text-stone-600 mb-1.5">
                    포트폴리오 제목
                  </label>
                  <input
                    type="text"
                    value={portTitle}
                    onChange={(e) => setPortTitle(e.target.value)}
                    placeholder="예: 꼬마 건축가의 무지개 성 프로젝트"
                    className="w-full px-3.5 py-2.5 rounded-xl border border-stone-200 text-xs sm:text-sm focus:outline-none focus:border-sky-400"
                  />
                </div>

                <div>
                  <label className="block text-xs font-bold text-stone-600 mb-1.5">
                    활동 스토리 핵심 내용
                  </label>
                  <textarea
                    rows={3}
                    value={portFact}
                    onChange={(e) => setPortFact(e.target.value)}
                    placeholder="활동 과정에서 아이가 집중하거나 성장한 모습을 간단히 적어주세요."
                    className="w-full p-3.5 rounded-xl border border-stone-200 text-xs sm:text-sm leading-relaxed focus:outline-none focus:border-sky-400"
                  />
                </div>

                <button
                  onClick={() => handleGeneratePortfolio('')}
                  disabled={isGeneratingPort}
                  className="w-full py-3.5 rounded-2xl bg-sky-500 hover:bg-sky-600 disabled:bg-sky-300 text-white font-extrabold text-sm shadow-2xs flex items-center justify-center gap-2 transition cursor-pointer"
                >
                  <Sparkles className="w-4 h-4" />
                  <span>
                    {isGeneratingPort
                      ? 'EduAid AI 문구 작성 중...'
                      : 'AI 포트폴리오 자동 생성'}
                  </span>
                </button>
              </div>

              <div className="lg:col-span-7 space-y-4 sm:space-y-5">
                <div className="bg-white rounded-2xl sm:rounded-3xl p-4 sm:p-6 border border-stone-200/80 space-y-4">
                  <div className="flex flex-wrap items-center justify-between gap-2">
                    <div className="flex items-center gap-1.5">
                      {[
                        { id: 'pastel', label: '따뜻한 햇살' },
                        { id: 'nature', label: '숲속 자연' },
                        { id: 'classic', label: '깔끔한 앨범' },
                      ].map((theme) => (
                        <button
                          key={theme.id}
                          onClick={() => setPortTheme(theme.id)}
                          className={`px-2.5 py-1.5 rounded-xl text-[11px] sm:text-xs font-bold transition cursor-pointer ${
                            portTheme === theme.id
                              ? 'bg-sky-500 text-white'
                              : 'bg-stone-100 text-stone-600 hover:bg-stone-200'
                          }`}
                        >
                          {theme.label}
                        </button>
                      ))}
                    </div>

                    <div className="flex items-center gap-1.5 sm:gap-2">
                      <button
                        onClick={() =>
                          handleDownloadPortfolioPng(
                            portfolioCardRef.current,
                            portChild?.name,
                            portTitle
                          )
                        }
                        disabled={isExportingImage}
                        className="flex items-center gap-1 px-3 py-1.5 sm:px-3.5 sm:py-2 rounded-xl bg-stone-900 hover:bg-stone-800 text-white text-xs font-bold cursor-pointer"
                      >
                        <Download className="w-3.5 h-3.5 text-amber-400" />
                        <span>{isExportingImage ? '저장 중' : '이미지 저장'}</span>
                      </button>

                      <button
                        onClick={handleSavePortfolioToArchive}
                        className="flex items-center gap-1 px-3 py-1.5 sm:px-3.5 sm:py-2 rounded-xl bg-emerald-600 hover:bg-emerald-700 text-white text-xs font-bold cursor-pointer"
                      >
                        <CheckCircle2 className="w-3.5 h-3.5" />
                        <span>보관함 저장</span>
                      </button>
                    </div>
                  </div>

                  <div
                    ref={portfolioCardRef}
                    className={`rounded-2xl sm:rounded-3xl p-4 sm:p-6 border transition-all ${
                      portTheme === 'pastel'
                        ? 'bg-gradient-to-br from-amber-50 via-orange-50 to-rose-50 border-amber-200'
                        : portTheme === 'nature'
                        ? 'bg-gradient-to-br from-emerald-50 via-teal-50 to-lime-50 border-emerald-200'
                        : 'bg-white border-stone-300 shadow-2xs'
                    }`}
                  >
                    <div className="flex items-center justify-between mb-3 sm:mb-4 gap-2">
                      <div className="flex items-center gap-2 sm:gap-2.5 min-w-0">
                        {portChild?.photoUrl ? (
                          <img
                            src={portChild.photoUrl}
                            alt={portChild.name}
                            className="w-9 h-9 sm:w-10 sm:h-10 rounded-xl object-cover shrink-0"
                          />
                        ) : (
                          <span className="text-2xl sm:text-3xl shrink-0">
                            {portChild?.avatar || '🧒🏻'}
                          </span>
                        )}
                        <div className="min-w-0">
                          <div className="text-[11px] font-bold text-stone-500 truncate">
                            {currentUser.centerName} 성장 포트폴리오 · {todayFormatted}
                          </div>
                          <h3 className="text-base sm:text-lg font-extrabold text-stone-900 truncate">
                            {portChild?.name || '원아'}의 「{portTitle || '성장 기록'}」
                          </h3>
                        </div>
                      </div>
                      <Heart className="w-5 h-5 text-rose-400 fill-rose-400 shrink-0" />
                    </div>

                    <div className="grid grid-cols-1 sm:grid-cols-12 gap-3.5 sm:gap-4 items-center">
                      <div className="sm:col-span-5 aspect-[4/3] rounded-2xl overflow-hidden border-2 border-white shadow-xs bg-white/70 flex items-center justify-center">
                        {portPhotoUrl ? (
                          <img
                            src={portPhotoUrl}
                            crossOrigin="anonymous"
                            alt="포트폴리오 대표 사진"
                            className="w-full h-full object-cover"
                          />
                        ) : (
                          <div className="text-center p-3 text-xs text-stone-400">
                            대표 사진을 선택해 주세요
                          </div>
                        )}
                      </div>
                      <div className="sm:col-span-7 bg-white/95 rounded-2xl p-3.5 sm:p-4 border border-white">
                        <textarea
                          rows={5}
                          value={portResult}
                          onChange={(e) => setPortResult(e.target.value)}
                          placeholder="위에서 [AI 포트폴리오 자동 생성] 버튼을 누르면 사진과 어우러지는 성장 스토리 카드가 완성됩니다."
                          className="w-full bg-transparent text-xs sm:text-sm text-stone-700 leading-relaxed focus:outline-none resize-none"
                        />
                      </div>
                    </div>
                  </div>

                  <div className="bg-sky-50/80 border border-sky-200 rounded-2xl p-3.5 sm:p-4 space-y-2.5">
                    <div className="flex flex-wrap items-center justify-between gap-2">
                      <span className="text-xs font-extrabold text-sky-900 flex items-center gap-1.5">
                        <Wand2 className="w-3.5 h-3.5 text-sky-600" />
                        <span>포트폴리오 문구 즉시 피드백</span>
                      </span>
                      <div className="flex flex-wrap gap-1.5">
                        {['감성적인 어조로', '탐구력 강조', '한 줄 더 추가'].map((chip) => (
                          <button
                            key={chip}
                            disabled={isGeneratingPort}
                            onClick={() => handleGeneratePortfolio(chip)}
                            className="px-2.5 py-1 rounded-lg bg-white hover:bg-sky-100 border border-sky-200 text-[11px] font-bold text-sky-900 cursor-pointer"
                          >
                            + {chip}
                          </button>
                        ))}
                      </div>
                    </div>
                    <div className="flex flex-col sm:flex-row gap-2">
                      <input
                        type="text"
                        value={portFeedback}
                        onChange={(e) => setPortFeedback(e.target.value)}
                        onKeyDown={(e) =>
                          e.key === 'Enter' &&
                          portFeedback.trim() &&
                          handleGeneratePortfolio(portFeedback)
                        }
                        placeholder="예: 아이가 집중하던 표정과 성취감을 더 생생하게 묘사해줘"
                        className="flex-1 min-w-0 px-3.5 py-2.5 rounded-xl bg-white border border-sky-200 text-xs sm:text-sm focus:outline-none focus:border-sky-500"
                      />
                      <button
                        onClick={() =>
                          portFeedback.trim() && handleGeneratePortfolio(portFeedback)
                        }
                        disabled={isGeneratingPort || !portFeedback.trim()}
                        className="px-4 py-2.5 rounded-xl bg-stone-900 hover:bg-stone-800 disabled:bg-stone-300 text-white text-xs font-bold flex items-center justify-center gap-1.5 shrink-0 cursor-pointer"
                      >
                        <Send className="w-3.5 h-3.5" />
                        <span>{isGeneratingPort ? '수정 중...' : '피드백 반영'}</span>
                      </button>
                    </div>
                  </div>
                </div>
              </div>
            </div>
          )}

          {/* ================= TAB 5: 나의 보관함 ================= */}
          {activeTab === 'archive' && currentUser && (
            <div className="space-y-4 sm:space-y-6">
              <div className="flex flex-wrap items-center justify-between gap-3">
                <div>
                  <h2 className="text-base sm:text-lg font-extrabold text-stone-900">
                    {currentUser.name} 선생님의 나의 보관함
                  </h2>
                  <p className="text-xs sm:text-sm text-stone-500">
                    사진 앨범, 레포트 카드, 포트폴리오 카드가 계정에 안전하게 보관됩니다.
                  </p>
                </div>
                <button
                  onClick={() => window.print()}
                  className="flex items-center gap-1.5 px-3.5 py-2 rounded-xl bg-stone-800 hover:bg-stone-700 text-white text-xs sm:text-sm font-bold cursor-pointer"
                >
                  <Printer className="w-4 h-4" />
                  <span>인쇄 / PDF 저장</span>
                </button>
              </div>

              <div className="flex gap-2 overflow-x-auto border-b border-stone-200 pb-3">
                <button
                  onClick={() => setArchiveSubTab('albums')}
                  className={`flex items-center gap-1.5 px-3.5 py-2 rounded-2xl text-xs sm:text-sm font-extrabold transition cursor-pointer shrink-0 ${
                    archiveSubTab === 'albums'
                      ? 'bg-emerald-500 text-white shadow-2xs'
                      : 'bg-white text-stone-600 border border-stone-200 hover:bg-emerald-50'
                  }`}
                >
                  <Album className="w-4 h-4" />
                  <span>사진 앨범 ({savedAlbums.length})</span>
                </button>
                <button
                  onClick={() => setArchiveSubTab('reports')}
                  className={`flex items-center gap-1.5 px-3.5 py-2 rounded-2xl text-xs sm:text-sm font-extrabold transition cursor-pointer shrink-0 ${
                    archiveSubTab === 'reports'
                      ? 'bg-amber-500 text-white shadow-2xs'
                      : 'bg-white text-stone-600 border border-stone-200 hover:bg-amber-50'
                  }`}
                >
                  <FileText className="w-4 h-4" />
                  <span>레포트 카드 ({savedReports.length})</span>
                </button>
                <button
                  onClick={() => setArchiveSubTab('portfolios')}
                  className={`flex items-center gap-1.5 px-3.5 py-2 rounded-2xl text-xs sm:text-sm font-extrabold transition cursor-pointer shrink-0 ${
                    archiveSubTab === 'portfolios'
                      ? 'bg-sky-500 text-white shadow-2xs'
                      : 'bg-white text-stone-600 border border-stone-200 hover:bg-sky-50'
                  }`}
                >
                  <LayoutGrid className="w-4 h-4" />
                  <span>포트폴리오 ({savedPortfolios.length})</span>
                </button>
              </div>

              {archiveSubTab === 'albums' && (
                <div className="grid grid-cols-1 md:grid-cols-2 gap-4 sm:gap-5">
                  {savedAlbums.length === 0 ? (
                    <div className="col-span-2 py-12 text-center bg-white rounded-3xl border border-stone-200 text-xs sm:text-sm text-stone-400">
                      저장된 사진 앨범이 없습니다. [사진 자동 정리]에서 사진을 선택해 앨범으로 저장해 보세요!
                    </div>
                  ) : (
                    savedAlbums.map((alb) => {
                      const child = children.find((c) => c.id === alb.childId);
                      return (
                        <div
                          key={alb.id}
                          className="bg-white rounded-2xl sm:rounded-3xl p-4 sm:p-5 border border-stone-200/90 shadow-2xs space-y-3"
                        >
                          <div className="flex items-center justify-between gap-2">
                            <div className="flex items-center gap-2 min-w-0">
                              <span className="text-xl shrink-0">{child?.avatar || '📸'}</span>
                              <span className="font-extrabold text-sm text-stone-900 truncate">
                                {alb.title}
                              </span>
                            </div>
                            <span className="text-xs text-stone-400 shrink-0">{alb.date}</span>
                          </div>
                          <div className="grid grid-cols-3 gap-2">
                            {alb.photoUrls.map((url, idx) => (
                              <div
                                key={idx}
                                className="aspect-square rounded-xl overflow-hidden bg-stone-100"
                              >
                                <img src={url} alt="" className="w-full h-full object-cover" />
                              </div>
                            ))}
                          </div>
                          <div className="flex justify-end pt-2 border-t border-stone-100">
                            <button
                              onClick={() => handleDeleteArchiveItem('album', alb.id)}
                              className="text-xs text-rose-500 hover:text-rose-700 flex items-center gap-1 cursor-pointer"
                            >
                              <Trash2 className="w-3.5 h-3.5" />
                              <span>앨범 삭제</span>
                            </button>
                          </div>
                        </div>
                      );
                    })
                  )}
                </div>
              )}

              {archiveSubTab === 'reports' && (
                <div className="grid grid-cols-1 md:grid-cols-2 gap-4 sm:gap-5">
                  {savedReports.length === 0 ? (
                    <div className="col-span-2 py-12 text-center bg-white rounded-3xl border border-stone-200 text-xs sm:text-sm text-stone-400">
                      저장된 레포트 카드가 없습니다. [AI 레포트 카드]에서 작성 후 저장해 보세요!
                    </div>
                  ) : (
                    savedReports.map((rep) => {
                      const child = children.find((c) => c.id === rep.childId);
                      return (
                        <div
                          key={rep.id}
                          className="bg-white rounded-2xl sm:rounded-3xl p-4 sm:p-5 border border-stone-200/90 shadow-2xs flex flex-col justify-between space-y-4"
                        >
                          <div className="space-y-2.5">
                            <div className="flex items-center justify-between">
                              <div className="flex items-center gap-2">
                                <span className="text-xl">{child?.avatar || '🧒🏻'}</span>
                                <span className="font-bold text-sm text-stone-900">
                                  {child?.name || '원아'}
                                </span>
                                <span className="text-[11px] px-2 py-0.5 rounded-md bg-amber-100 text-amber-800 font-semibold">
                                  레포트
                                </span>
                              </div>
                              <span className="text-xs text-stone-400">{rep.date}</span>
                            </div>
                            <h3 className="font-extrabold text-sm sm:text-base text-stone-900">
                              {rep.title}
                            </h3>
                            <p className="text-xs sm:text-sm text-stone-600 leading-relaxed whitespace-pre-line bg-[#FDFBF7] p-3.5 rounded-2xl border border-stone-100">
                              {rep.content}
                            </p>
                          </div>
                          <div className="flex items-center justify-between pt-2 border-t border-stone-100">
                            <button
                              onClick={() => {
                                navigator.clipboard.writeText(rep.content);
                                showToast('레포트 텍스트가 복사되었습니다.');
                              }}
                              className="flex items-center gap-1.5 text-xs font-bold text-stone-600 hover:text-stone-900 cursor-pointer"
                            >
                              <Copy className="w-3.5 h-3.5" />
                              <span>텍스트 복사</span>
                            </button>
                            <button
                              onClick={() => handleDeleteArchiveItem('report', rep.id)}
                              className="text-xs text-rose-500 hover:text-rose-700 flex items-center gap-1 cursor-pointer"
                            >
                              <Trash2 className="w-3.5 h-3.5" />
                              <span>삭제</span>
                            </button>
                          </div>
                        </div>
                      );
                    })
                  )}
                </div>
              )}

              {archiveSubTab === 'portfolios' && (
                <div className="grid grid-cols-1 md:grid-cols-2 gap-4 sm:gap-5">
                  {savedPortfolios.length === 0 ? (
                    <div className="col-span-2 py-12 text-center bg-white rounded-3xl border border-stone-200 text-xs sm:text-sm text-stone-400">
                      저장된 포트폴리오 카드가 없습니다. [AI 포트폴리오]에서 제작 후 저장해 보세요!
                    </div>
                  ) : (
                    savedPortfolios.map((port) => {
                      const child = children.find((c) => c.id === port.childId);
                      return (
                        <div
                          key={port.id}
                          className="bg-white rounded-2xl sm:rounded-3xl p-4 sm:p-5 border border-stone-200/90 shadow-2xs flex flex-col justify-between space-y-4"
                        >
                          <div className="space-y-3">
                            <div className="flex items-center justify-between">
                              <div className="flex items-center gap-2">
                                <span className="text-xl">{child?.avatar || '🧒🏻'}</span>
                                <span className="font-bold text-sm text-stone-900">
                                  {child?.name || '원아'}
                                </span>
                                <span className="text-[11px] px-2 py-0.5 rounded-md bg-sky-100 text-sky-800 font-semibold">
                                  포트폴리오
                                </span>
                              </div>
                              <span className="text-xs text-stone-400">{port.date}</span>
                            </div>
                            {port.photoUrl && (
                              <div className="aspect-[16/9] rounded-2xl overflow-hidden bg-stone-100">
                                <img
                                  src={port.photoUrl}
                                  alt={port.title}
                                  className="w-full h-full object-cover"
                                />
                              </div>
                            )}
                            <h3 className="font-extrabold text-sm sm:text-base text-stone-900">
                              {port.title}
                            </h3>
                            <p className="text-xs sm:text-sm text-stone-600 leading-relaxed whitespace-pre-line bg-sky-50/40 p-3.5 rounded-2xl border border-sky-100">
                              {port.content}
                            </p>
                          </div>
                          <div className="flex items-center justify-between pt-2 border-t border-stone-100">
                            <button
                              onClick={() => {
                                navigator.clipboard.writeText(port.content);
                                showToast('포트폴리오 문구가 복사되었습니다.');
                              }}
                              className="flex items-center gap-1.5 text-xs font-bold text-stone-600 hover:text-stone-900 cursor-pointer"
                            >
                              <Copy className="w-3.5 h-3.5" />
                              <span>문구 복사</span>
                            </button>
                            <button
                              onClick={() => handleDeleteArchiveItem('portfolio', port.id)}
                              className="text-xs text-rose-500 hover:text-rose-700 flex items-center gap-1 cursor-pointer"
                            >
                              <Trash2 className="w-3.5 h-3.5" />
                              <span>삭제</span>
                            </button>
                          </div>
                        </div>
                      );
                    })
                  )}
                </div>
              )}
            </div>
          )}
        </main>
      </div>

      {/* ================= 모바일 / 좁은 창 전용 하단 고정 탭 내비게이션 바 ================= */}
      <nav className="md:hidden fixed bottom-0 inset-x-0 z-30 bg-white/95 backdrop-blur-md border-t border-amber-200/80 px-1.5 py-1.5 flex items-center justify-around shadow-[0_-4px_12px_rgba(0,0,0,0.04)]">
        {navItems.map((item) => {
          const Icon = item.icon;
          const isActive = activeTab === item.id;
          const isLocked = item.requiresAuth && !currentUser;
          return (
            <button
              key={item.id}
              onClick={() => handleNavClick(item)}
              className={`relative flex flex-col items-center justify-center py-1.5 px-2 rounded-xl transition cursor-pointer flex-1 ${
                isActive ? 'text-amber-600 font-extrabold bg-amber-50/90' : 'text-stone-500 font-semibold'
              }`}
            >
              <div className="relative">
                <Icon className="w-5 h-5" />
                {isLocked && (
                  <span className="absolute -top-1 -right-1.5 w-3.5 h-3.5 rounded-full bg-stone-800 text-amber-400 flex items-center justify-center">
                    <Lock className="w-2 h-2" />
                  </span>
                )}
              </div>
              <span className="text-[10px] mt-1 tracking-tight whitespace-nowrap">
                {item.shortLabel}
              </span>
            </button>
          );
        })}
      </nav>

      {/* ================= 개선된 모달: 유사 사진 폴더 / 다중 선택 사진 열기 창 ================= */}
      {openedViewerData && (
        <div className="fixed inset-0 z-50 bg-stone-900/65 backdrop-blur-xs flex items-center justify-center p-2.5 sm:p-5">
          <div className="bg-white rounded-2xl sm:rounded-3xl max-w-3xl w-full p-3 sm:p-6 space-y-3 sm:space-y-4 shadow-2xl border border-amber-200 max-h-[88vh] flex flex-col">
            {/* 모바일에서 제목이 세로로 길어지지 않도록 슬림한 1줄 헤더로 고정 */}
            <div className="flex items-center justify-between gap-2 pb-2 sm:pb-3 border-b border-stone-100 shrink-0">
              <div className="flex items-center gap-2 min-w-0">
                <div className="w-7 h-7 sm:w-9 sm:h-9 rounded-lg sm:rounded-xl bg-amber-100 text-amber-700 flex items-center justify-center shrink-0">
                  <FolderOpen className="w-4 h-4 sm:w-5 sm:h-5" />
                </div>
                <div className="min-w-0 flex items-center gap-1.5 sm:block">
                  <h3 className="text-xs sm:text-base font-extrabold text-stone-900 truncate">
                    {openedViewerData.title}
                  </h3>
                  <span className="px-1.5 py-0.5 rounded-md bg-amber-100 text-amber-900 text-[10px] sm:text-xs font-extrabold shrink-0 sm:hidden">
                    {openedViewerData.items.length}장
                  </span>
                  <p className="hidden sm:block text-xs text-stone-500 truncate">
                    {openedViewerData.subtitle} (총 {openedViewerData.items.length}장)
                  </p>
                </div>
              </div>
              <button
                onClick={() => setOpenedViewerData(null)}
                aria-label="폴더 닫기"
                className="p-1.5 sm:p-2 rounded-lg sm:rounded-xl bg-stone-100 hover:bg-stone-200 text-stone-600 cursor-pointer shrink-0"
              >
                <X className="w-4 h-4 sm:w-5 sm:h-5" />
              </button>
            </div>

            {/* 사진 목록 그리드: 모바일에서도 2열로 깔끔하게 배치되어 스크롤이 편함 */}
            <div className="overflow-y-auto pr-0.5 grid grid-cols-2 sm:grid-cols-3 gap-2 sm:gap-3.5 flex-1">
              {openedViewerData.items.map((item, idx) => (
                <div
                  key={`${item.id}_${idx}`}
                  className="rounded-xl sm:rounded-2xl border border-stone-200 overflow-hidden bg-stone-50 flex flex-col justify-between"
                >
                  <div className="aspect-[4/3] relative overflow-hidden bg-stone-100">
                    <img
                      src={item.url}
                      alt={item.title}
                      className="w-full h-full object-cover"
                    />
                    <span className="absolute top-1.5 left-1.5 px-1.5 py-0.5 rounded-md bg-stone-900/75 text-white text-[10px] font-bold">
                      #{idx + 1}
                    </span>
                  </div>
                  <div className="p-2 sm:p-2.5 bg-white flex items-center justify-between gap-1.5">
                    <span className="text-[11px] sm:text-xs font-semibold text-stone-700 truncate">
                      {item.title}
                    </span>
                    <div className="flex items-center gap-1 shrink-0">
                      <button
                        onClick={() => {
                          if (!currentUser) {
                            setOpenedViewerData(null);
                            requireAuth('portfolio');
                            return;
                          }
                          setPortPhotoUrl(item.url);
                          setPortTitle(item.title);
                          setOpenedViewerData(null);
                          setActiveTab('portfolio');
                          showToast('선택한 사진이 포트폴리오 대표 사진으로 적용되었습니다.');
                        }}
                        title="포트폴리오에 사용"
                        className="px-2 py-1 rounded-md bg-sky-50 hover:bg-sky-100 text-sky-800 text-[10px] sm:text-[11px] font-bold cursor-pointer"
                      >
                        사용
                      </button>
                      <button
                        onClick={() => handleDeletePhotoInsideViewer(item)}
                        title="이 사진만 삭제"
                        className="p-1 sm:p-1.5 rounded-md text-stone-400 hover:text-rose-600 hover:bg-rose-50 cursor-pointer"
                      >
                        <Trash2 className="w-3.5 h-3.5" />
                      </button>
                    </div>
                  </div>
                </div>
              ))}
            </div>

            <div className="flex items-center justify-end pt-2 sm:pt-3 border-t border-stone-100 shrink-0">
              <button
                onClick={() => setOpenedViewerData(null)}
                className="w-full sm:w-auto px-5 py-2 sm:py-2.5 rounded-xl bg-stone-900 hover:bg-stone-800 text-white text-xs sm:text-sm font-bold cursor-pointer"
              >
                폴더 닫기
              </button>
            </div>
          </div>
        </div>
      )}

      {/* ================= 모달 1: 로그인 / 회원가입 ================= */}
      {showAuthModal && (
        <div className="fixed inset-0 z-50 bg-stone-900/55 backdrop-blur-xs flex items-center justify-center p-4">
          <div className="bg-white rounded-3xl max-w-md w-full p-5 sm:p-7 space-y-5 shadow-2xl border border-amber-200 max-h-[90vh] overflow-y-auto">
            <div className="flex items-center justify-between">
              <div className="flex items-center gap-2.5">
                <div className="w-9 h-9 rounded-2xl bg-gradient-to-br from-amber-400 to-orange-500 flex items-center justify-center text-white shrink-0">
                  <GraduationCap className="w-5 h-5" />
                </div>
                <div>
                  <h3 className="text-base sm:text-lg font-black text-stone-900">
                    Edu<span className="text-amber-500">Aid</span>{' '}
                    {authMode === 'login' ? '교사 로그인' : '무료 회원가입'}
                  </h3>
                  <p className="text-xs text-stone-500">
                    우리 반 원아 수첩과 EduAid AI 자동 저장 연결
                  </p>
                </div>
              </div>
              <button
                onClick={() => setShowAuthModal(false)}
                className="text-stone-400 hover:text-stone-700 cursor-pointer"
              >
                <X className="w-5 h-5" />
              </button>
            </div>

            <form onSubmit={handleAuthSubmit} className="space-y-3.5">
              {authMode === 'signup' && (
                <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5">
                  <div>
                    <label className="block text-xs font-bold text-stone-700 mb-1">
                      선생님 성함 *
                    </label>
                    <input
                      type="text"
                      value={authName}
                      onChange={(e) => setAuthName(e.target.value)}
                      placeholder="예: 김지현"
                      className="w-full px-3.5 py-2.5 rounded-xl border border-stone-200 text-sm focus:outline-none focus:border-amber-400"
                    />
                  </div>
                  <div>
                    <label className="block text-xs font-bold text-stone-700 mb-1">
                      기관명 / 반 이름
                    </label>
                    <input
                      type="text"
                      value={authCenterName}
                      onChange={(e) => setAuthCenterName(e.target.value)}
                      placeholder="예: 해바라기반"
                      className="w-full px-3.5 py-2.5 rounded-xl border border-stone-200 text-sm focus:outline-none focus:border-amber-400"
                    />
                  </div>
                </div>
              )}

              <div>
                <label className="block text-xs font-bold text-stone-700 mb-1">이메일 주소 *</label>
                <input
                  type="email"
                  value={authEmail}
                  onChange={(e) => setAuthEmail(e.target.value)}
                  placeholder="teacher@example.com"
                  className="w-full px-3.5 py-2.5 rounded-xl border border-stone-200 text-sm focus:outline-none focus:border-amber-400"
                />
              </div>

              <div>
                <label className="block text-xs font-bold text-stone-700 mb-1">
                  비밀번호 (6자리 이상) *
                </label>
                <input
                  type="password"
                  value={authPassword}
                  onChange={(e) => setAuthPassword(e.target.value)}
                  placeholder="비밀번호 입력"
                  className="w-full px-3.5 py-2.5 rounded-xl border border-stone-200 text-sm focus:outline-none focus:border-amber-400"
                />
              </div>

              {authError && (
                <p className="text-xs font-semibold text-rose-600 bg-rose-50 px-3 py-2 rounded-xl">
                  {authError}
                </p>
              )}

              <button
                type="submit"
                disabled={isSubmittingAuth}
                className="w-full py-3 rounded-2xl bg-stone-900 hover:bg-stone-800 disabled:bg-stone-400 text-white font-extrabold text-sm flex items-center justify-center gap-2 transition cursor-pointer"
              >
                {authMode === 'login' ? (
                  <>
                    <LogIn className="w-4 h-4 text-amber-400" />
                    <span>{isSubmittingAuth ? '로그인 중...' : '로그인하고 원아 수첩 열기'}</span>
                  </>
                ) : (
                  <>
                    <UserPlus className="w-4 h-4 text-amber-400" />
                    <span>{isSubmittingAuth ? '가입 처리 중...' : '무료 회원가입 완료'}</span>
                  </>
                )}
              </button>
            </form>

            <div className="text-center pt-2 border-t border-stone-100">
              {authMode === 'login' ? (
                <button
                  onClick={() => {
                    setAuthMode('signup');
                    setAuthError('');
                  }}
                  className="text-xs font-bold text-stone-600 hover:text-amber-600 cursor-pointer"
                >
                  아직 EduAid 계정이 없으신가요? <span className="underline">무료 회원가입</span>
                </button>
              ) : (
                <button
                  onClick={() => {
                    setAuthMode('login');
                    setAuthError('');
                  }}
                  className="text-xs font-bold text-stone-600 hover:text-amber-600 cursor-pointer"
                >
                  이미 계정이 있으신가요? <span className="underline">로그인하기</span>
                </button>
              )}
            </div>
          </div>
        </div>
      )}

      {/* ================= 모달 2: 우리 원 양식 학습 ================= */}
      {showGuidelineModal && (
        <div className="fixed inset-0 z-50 bg-stone-900/50 backdrop-blur-xs flex items-center justify-center p-4">
          <div className="bg-white rounded-3xl max-w-2xl w-full p-5 sm:p-6 space-y-5 shadow-xl border border-amber-200 max-h-[90vh] overflow-y-auto">
            <div className="flex items-center justify-between pb-3 border-b border-stone-100">
              <div className="flex items-center gap-2.5">
                <div className="w-9 h-9 rounded-xl bg-amber-100 text-amber-700 flex items-center justify-center shrink-0">
                  <Wand2 className="w-5 h-5" />
                </div>
                <div>
                  <h3 className="text-base sm:text-lg font-extrabold text-stone-900">
                    우리 원 레포트 카드 양식 AI 학습
                  </h3>
                  <p className="text-xs text-stone-500">
                    관찰일지·알림장 텍스트 파일을 올리면 EduAid AI가 문체와 규칙을 추출합니다.
                  </p>
                </div>
              </div>
              <button
                onClick={() => setShowGuidelineModal(false)}
                className="text-stone-400 hover:text-stone-700 cursor-pointer"
              >
                <X className="w-5 h-5" />
              </button>
            </div>

            <div className="bg-amber-50/70 border border-dashed border-amber-300 rounded-2xl p-4 space-y-3">
              <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
                <div>
                  <div className="text-xs sm:text-sm font-bold text-stone-900">
                    기존 레포트 카드 / 관찰일지 올리기
                  </div>
                  <div className="text-[11px] sm:text-xs text-stone-500">
                    지원 형식: .txt, .md, .csv, .hwp, .hwpx, .pdf, .docx
                  </div>
                </div>
                <div className="flex items-center gap-2 shrink-0">
                  <input
                    ref={docInputRef}
                    type="file"
                    accept=".txt,.md,.csv,.hwp,.hwpx,.pdf,.doc,.docx"
                    onChange={handleAnalyzeTemplateDoc}
                    className="hidden"
                  />
                  <button
                    onClick={() => docInputRef.current?.click()}
                    disabled={isAnalyzingDoc}
                    className="px-4 py-2 rounded-xl bg-amber-500 hover:bg-amber-600 text-white text-xs font-bold cursor-pointer"
                  >
                    {isAnalyzingDoc ? 'AI 분석 중...' : '문서 파일 선택'}
                  </button>
                </div>
              </div>

              {uploadedSampleFiles.length > 0 && (
                <div className="flex flex-wrap gap-2 pt-1">
                  {uploadedSampleFiles.map((file) => (
                    <span
                      key={file.id}
                      className="inline-flex items-center gap-1.5 px-2.5 py-1 rounded-lg bg-white border border-amber-200 text-xs font-semibold text-stone-700 max-w-full"
                    >
                      <FileText className="w-3.5 h-3.5 text-amber-600 shrink-0" />
                      <span className="truncate">{file.name}</span>
                      <span className="text-[10px] text-emerald-600 font-bold shrink-0">완료</span>
                    </span>
                  ))}
                </div>
              )}
            </div>

            <div className="space-y-3">
              <div className="flex items-center justify-between">
                <h4 className="text-xs sm:text-sm font-extrabold text-stone-900">
                  적용 중인 우리 원 작성 규칙 ({learnedRules.length}건)
                </h4>
              </div>

              <div className="space-y-2 max-h-52 overflow-y-auto pr-1">
                {learnedRules.map((rule) => (
                  <div
                    key={rule.id}
                    className="flex items-start justify-between gap-3 p-3 rounded-2xl bg-[#FDFBF7] border border-stone-200/90"
                  >
                    <div className="space-y-1">
                      <span className="inline-block text-[11px] font-bold px-2 py-0.5 rounded-md bg-amber-100 text-amber-900">
                        {rule.category}
                      </span>
                      <p className="text-xs sm:text-sm text-stone-700 leading-relaxed">
                        {rule.text}
                      </p>
                    </div>
                    <button
                      onClick={() => handleDeleteRule(rule.id)}
                      className="p-1.5 text-stone-400 hover:text-rose-600 rounded-lg hover:bg-rose-50 transition cursor-pointer shrink-0"
                    >
                      <Trash2 className="w-4 h-4" />
                    </button>
                  </div>
                ))}
              </div>

              <div className="pt-2 border-t border-stone-100">
                <label className="block text-xs font-bold text-stone-700 mb-1.5">
                  직접 작성 규칙 추가하기
                </label>
                <div className="flex flex-col sm:flex-row gap-2">
                  <select
                    value={newRuleCategory}
                    onChange={(e) => setNewRuleCategory(e.target.value)}
                    className="px-3 py-2 rounded-xl border border-stone-200 text-xs font-bold bg-stone-50 text-stone-700 focus:outline-none focus:border-amber-400"
                  >
                    <option value="표현 강조">표현 강조</option>
                    <option value="문체 및 어조">문체 및 어조</option>
                    <option value="금지 표현">금지 표현</option>
                    <option value="마무리 인사">마무리 인사</option>
                  </select>
                  <input
                    type="text"
                    value={newRuleText}
                    onChange={(e) => setNewRuleText(e.target.value)}
                    onKeyDown={(e) => e.key === 'Enter' && handleAddCustomRule()}
                    placeholder="예: 다른 친구와 비교하는 표현은 사용하지 않습니다."
                    className="flex-1 min-w-0 px-3.5 py-2 rounded-xl border border-stone-200 text-xs sm:text-sm focus:outline-none focus:border-amber-400"
                  />
                  <button
                    onClick={handleAddCustomRule}
                    className="px-4 py-2 rounded-xl bg-stone-800 hover:bg-stone-700 text-white text-xs font-bold shrink-0 cursor-pointer"
                  >
                    + 추가
                  </button>
                </div>
              </div>
            </div>

            <div className="flex items-center justify-end pt-2 border-t border-stone-100">
              <button
                onClick={() => {
                  setShowGuidelineModal(false);
                  showToast(`총 ${learnedRules.length}개의 학습 규칙이 저장되었습니다!`);
                }}
                className="w-full sm:w-auto px-5 py-2.5 rounded-xl bg-amber-500 hover:bg-amber-600 text-white text-sm font-bold cursor-pointer"
              >
                확인 및 적용 완료
              </button>
            </div>
          </div>
        </div>
      )}

      {/* ================= 모달 3: 새 원아 등록 ================= */}
      {showAddChildModal && (
        <div className="fixed inset-0 z-50 bg-stone-900/50 backdrop-blur-xs flex items-center justify-center p-4">
          <div className="bg-white rounded-3xl max-w-md w-full p-5 sm:p-6 space-y-4 shadow-xl border border-amber-200">
            <div className="flex items-center justify-between">
              <h3 className="text-lg font-extrabold text-stone-900">새 원아 프로필 등록</h3>
              <button
                onClick={() => setShowAddChildModal(false)}
                className="text-stone-400 hover:text-stone-700 cursor-pointer"
              >
                <X className="w-5 h-5" />
              </button>
            </div>
            <p className="text-xs text-stone-500">
              원아 이름과 기준 얼굴 사진을 함께 등록하면 대량 사진 업로드 시 자동으로 비교 분류됩니다.
            </p>

            <div className="flex items-center gap-4 bg-[#FDFBF7] p-3.5 rounded-2xl border border-amber-200/80">
              {newChildPhotoPreview ? (
                <img
                  src={newChildPhotoPreview}
                  alt="미리보기"
                  className="w-16 h-16 rounded-2xl object-cover border border-amber-300 shrink-0"
                />
              ) : (
                <div className="w-16 h-16 rounded-2xl bg-amber-100 text-amber-700 flex items-center justify-center shrink-0">
                  <Camera className="w-7 h-7" />
                </div>
              )}
              <div className="space-y-1.5">
                <div className="text-xs font-bold text-stone-800">기준 얼굴 사진 (선택)</div>
                <label className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-xl bg-stone-900 hover:bg-stone-800 text-white text-xs font-bold cursor-pointer">
                  <Upload className="w-3.5 h-3.5 text-amber-400" />
                  <span>{newChildPhotoPreview ? '다른 사진 고르기' : '얼굴 사진 선택'}</span>
                  <input
                    type="file"
                    accept="image/*"
                    onChange={(e) => {
                      const f = e.target.files?.[0];
                      if (!f) return;
                      setNewChildPhotoFile(f);
                      setNewChildPhotoPreview(URL.createObjectURL(f));
                    }}
                    className="hidden"
                  />
                </label>
              </div>
            </div>

            <div className="space-y-3">
              <div>
                <label className="block text-xs font-bold text-stone-700 mb-1">원아 이름 *</label>
                <input
                  type="text"
                  value={newChildName}
                  onChange={(e) => setNewChildName(e.target.value)}
                  placeholder="원아 이름 입력"
                  className="w-full px-3.5 py-2.5 rounded-xl border border-stone-200 text-sm focus:outline-none focus:border-amber-400"
                />
              </div>
              <div>
                <label className="block text-xs font-bold text-stone-700 mb-1">
                  연령 / 반 이름 (선택)
                </label>
                <input
                  type="text"
                  value={newChildAge}
                  onChange={(e) => setNewChildAge(e.target.value)}
                  placeholder={`예: 만 4세 (${currentUser?.centerName || '해바라기반'})`}
                  className="w-full px-3.5 py-2.5 rounded-xl border border-stone-200 text-sm focus:outline-none focus:border-amber-400"
                />
              </div>
            </div>

            <div className="flex justify-end gap-2 pt-2">
              <button
                onClick={() => setShowAddChildModal(false)}
                className="px-4 py-2 rounded-xl bg-stone-100 text-stone-700 text-sm font-bold cursor-pointer"
              >
                취소
              </button>
              <button
                onClick={handleCreateChild}
                disabled={isSavingChild || !newChildName.trim()}
                className="px-4 py-2 rounded-xl bg-amber-500 hover:bg-amber-600 disabled:bg-amber-300 text-white text-sm font-bold cursor-pointer"
              >
                {isSavingChild ? '등록 중...' : '등록하기'}
              </button>
            </div>
          </div>
        </div>
      )}

      {/* 하단 알림 토스트 */}
      {toast.message && (
        <div className="fixed bottom-20 md:bottom-6 left-1/2 -translate-x-1/2 md:left-auto md:right-6 md:translate-x-0 z-50 bg-stone-900 text-white px-4 py-3 rounded-2xl shadow-lg text-xs sm:text-sm font-semibold flex items-center gap-2.5 border border-stone-700 w-[92vw] sm:w-auto max-w-md justify-between">
          <div className="flex items-center gap-2 min-w-0">
            <CheckCircle2 className="w-4 h-4 text-amber-400 shrink-0" />
            <span className="truncate sm:whitespace-normal">{toast.message}</span>
          </div>
          {toast.canUndo && undoStack.length > 0 && (
            <button
              onClick={handleUndo}
              className="px-2.5 py-1 rounded-lg bg-amber-400 hover:bg-amber-300 text-stone-900 text-xs font-extrabold flex items-center gap-1 cursor-pointer shrink-0"
            >
              <Undo2 className="w-3 h-3" />
              <span>되돌리기</span>
            </button>
          )}
        </div>
      )}
    </div>
  );
}