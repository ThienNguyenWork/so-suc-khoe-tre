import { Component, ChangeDetectionStrategy, signal, computed, OnInit } from '@angular/core';

declare var SignaturePad: any;

interface LinkActivity {
  name: string;
  cccd: string;
  specialty: string;
  accessTime: string;
  status: 'Đã đăng nhập' | 'Đã xem';
}

interface GeneratedLink {
  id: number;
  url: string;
  createdAt: Date;
  expiresAt: Date;
  activity: LinkActivity[];
}

interface CheckupPeriod {
  id: string;
  name: string;
  link: GeneratedLink | null;
}

// New interfaces for doctor's workflow
interface HealthRecord {
  tuanHoan: string;
  hoHap: string;
  tieuHoa: string;
  thanTietNieu: string;
  thanKinhTamThan: string;
  khamLamSangKhac: string;
  ketLuan: string;
  signature: string | null;
}

interface Student {
  id: number;
  name: string;
  studentCode: string;
  classId: number;
  className: string;
  healthRecord: HealthRecord;
  status: 'Chưa khám' | 'Đã khám';
}

// New interfaces for cascading filters
interface SchoolClass {
  id: number;
  name: string;
}

interface Grade {
  id: number;
  name: string;
  classes: SchoolClass[];
}

interface GradeGroup {
  name: string;
  grades: Grade[];
}


@Component({
  selector: 'app-root',
  templateUrl: './app.component.html',
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class AppComponent implements OnInit {
  readonly adminName = signal('NGUYỄN NGỌC THANH');
  
  readonly currentView = signal<'main' | 'linkDashboard' | 'doctorLogin' | 'doctorDashboard'>('main');
  readonly isDoctorView = signal(false);
  
  readonly availableYears = signal(['2025-2026']);
  readonly selectedYear = signal(this.availableYears()[0]);

  readonly checkupPeriodsByYear = signal<Map<string, CheckupPeriod[]>>(new Map());
  
  readonly copiedLinkId = signal<number | null>(null);
  readonly detailedPeriod = signal<CheckupPeriod | null>(null);
  readonly showDateValidationError = signal(false);
  readonly showYearValidationError = signal(false);

  // Doctor Login State
  readonly activeLoginPeriod = signal<CheckupPeriod | null>(null);
  readonly loggedInDoctorInfo = signal<{ name: string; specialties: string[] } | null>(null);
  readonly doctorName = signal('');
  readonly doctorCccd = signal('');
  readonly specialtiesList = [
      'NHI KHOA', 'TAI-MŨI-HỌNG', 'MẮT', 'RĂNG-HÀM-MẶT', 
      'CƠ XƯƠNG KHỚP', 'CÁC CHUYÊN KHOA KHÁC', 'BÁC SĨ KẾT LUẬN'
  ];
  readonly doctorSpecialties = signal<{[key: string]: boolean}>({});
  readonly showReviewPopup = signal(false);
  readonly showSpecialtyConflictPopup = signal(false);
  readonly conflictingSpecialties = signal<{ specialty: string; doctor: string; }[]>([]);

  // Touched states for validation
  readonly doctorNameTouched = signal(false);
  readonly doctorCccdTouched = signal(false);
  readonly doctorSpecialtiesTouched = signal(false);

  // Doctor Dashboard State
  readonly gradeStructure = signal<GradeGroup[]>([]);
  readonly allStudents = signal<Student[]>([]);
  readonly selectedStudent = signal<Student | null>(null);
  readonly searchTerm = signal('');
  readonly selectedGradeId = signal<number | 'all'>('all');
  readonly selectedClassId = signal<number | 'all'>('all');
  readonly showUnexaminedOnly = signal(false);
  readonly showWelcomeAnimation = signal(false);
  readonly isWelcomeScreenExiting = signal(false);

  private classIdToGradeIdMap = new Map<number, number>();
  
  // Signature Pad State
  readonly signatureTab = signal<'draw' | 'upload'>('draw');
  private signaturePad: any;

  // Health Record Form Validation
  readonly healthRecordFormTouched = signal(false);
  readonly showSaveSuccessPopup = signal(false);

  // Granular validation computed signals
  readonly isNameValid = computed(() => this.doctorName().trim().split(' ').filter(n => n).length >= 2);
  readonly isCccdValid = computed(() => /^\d{12}$/.test(this.doctorCccd().trim()));
  readonly isSpecialtyValid = computed(() => Object.values(this.doctorSpecialties()).some(v => v));

  readonly isLoginFormValid = computed(() => this.isNameValid() && this.isCccdValid() && this.isSpecialtyValid());
  
  // Error message computed signals
  readonly doctorNameError = computed(() => {
    if (this.doctorNameTouched() && !this.isNameValid()) {
      return 'Vui lòng nhập đầy đủ họ và tên.';
    }
    return '';
  });

  readonly doctorCccdError = computed(() => {
    if (this.doctorCccdTouched() && !this.isCccdValid()) {
      return 'Vui lòng nhập đúng 12 chữ số CCCD.';
    }
    return '';
  });

  readonly doctorSpecialtiesError = computed(() => {
    if (this.doctorSpecialtiesTouched() && !this.isSpecialtyValid()) {
      return 'Vui lòng chọn ít nhất một chuyên khoa.';
    }
    return '';
  });

  readonly selectedSpecialties = computed(() => {
    return Object.entries(this.doctorSpecialties())
      .filter(([, isSelected]) => isSelected)
      .map(([specialty]) => specialty);
  });

  readonly displayedUserName = computed(() => {
    if (this.isDoctorView() && this.loggedInDoctorInfo()) {
        return `BS. ${this.loggedInDoctorInfo()!.name}`;
    }
    return this.adminName();
  });

  readonly availableClasses = computed(() => {
    const gradeId = this.selectedGradeId();
    if (gradeId === 'all') {
      return [];
    };
    for (const group of this.gradeStructure()) {
      const foundGrade = group.grades.find(g => g.id === gradeId);
      if (foundGrade) {
        return foundGrade.classes;
      }
    }
    return [];
  });

  readonly baseFilteredStudentList = computed(() => {
      const gradeId = this.selectedGradeId();
      const classId = this.selectedClassId();
      let students = this.allStudents();

      if (classId !== 'all') {
          students = students.filter(s => s.classId === classId);
      } else if (gradeId !== 'all') {
          const classIdsInGrade = this.availableClasses().map(c => c.id);
          students = students.filter(s => classIdsInGrade.includes(s.classId));
      }
      return students;
  });

  readonly filteredStudentList = computed(() => {
    let students = this.baseFilteredStudentList();
    const term = this.searchTerm().toLowerCase().trim();
    
    if (this.showUnexaminedOnly()) {
        students = students.filter(s => s.status === 'Chưa khám');
    }

    if (term) {
        students = students.filter(s => 
            s.name.toLowerCase().includes(term) || 
            s.studentCode.toLowerCase().includes(term)
        );
    }

    if (this.selectedGradeId() === 'all' && this.selectedClassId() === 'all') {
        return students.slice().sort((a, b) => {
            const gradeIdA = this.classIdToGradeIdMap.get(a.classId) ?? Infinity;
            const gradeIdB = this.classIdToGradeIdMap.get(b.classId) ?? Infinity;
            
            if (gradeIdA !== gradeIdB) {
                return gradeIdA - gradeIdB;
            }
            if (a.classId !== b.classId) {
                return a.classId - b.classId;
            }
            return a.name.localeCompare(b.name);
        });
    }

    return students;
  });

  readonly totalStudents = computed(() => this.baseFilteredStudentList().length);
  
  readonly unexaminedStudents = computed(() => this.baseFilteredStudentList().filter(s => s.status === 'Chưa khám').length);

  readonly currentYearPeriods = computed(() => {
    return this.checkupPeriodsByYear().get(this.selectedYear()) ?? [];
  });
  
  readonly nextYearInfo = computed(() => {
    const [start, end] = this.selectedYear().split('-').map(Number);
    return {
      previousYear: this.selectedYear(),
      nextYear: `${start + 1}-${end + 1}`,
      unlockDate: `31/05/${end}`,
      unlockDateTime: new Date(`${end}-05-31T23:59:59`),
    };
  });


  ngOnInit(): void {
    this.initializePeriodsForYear(this.selectedYear());
    this._initializeMockData();
  }

  private _initializeMockData(): void {
    const gradeGroups: GradeGroup[] = [
      {
        name: 'Mẫu Giáo',
        grades: [
          { id: 1, name: 'Khối Mầm', classes: [{id: 101, name: 'Mầm 1'}, {id: 102, name: 'Mầm 2'}] },
          { id: 2, name: 'Khối Chồi', classes: [{id: 201, name: 'Chồi 1'}, {id: 202, name: 'Chồi 2'}] },
          { id: 3, name: 'Khối Lá', classes: [{id: 301, name: 'Lá 1'}] },
        ]
      },
      {
        name: 'Nhà Trẻ',
        grades: [
          { id: 4, name: 'Khối 6-18 tháng', classes: [{id: 401, name: 'Nhóm 6-18 tháng'}] },
          { id: 5, name: 'Khối 19-24 tháng', classes: [{id: 501, name: 'Nhóm 19-24 tháng'}] },
          { id: 6, name: 'Khối 25-36 tháng', classes: [{id: 601, name: 'Nhóm 25-36 tháng'}] },
        ]
      }
    ];
    this.gradeStructure.set(gradeGroups);

    this.classIdToGradeIdMap.clear();
    for (const group of gradeGroups) {
      for (const grade of group.grades) {
        for (const cls of grade.classes) {
          this.classIdToGradeIdMap.set(cls.id, grade.id);
        }
      }
    }

    const students: Student[] = [
        { id: 1, name: 'VÕ GIA PHÚC', studentCode: 'SBN5911546123', classId: 201, className: 'Chồi 1', status: 'Chưa khám', healthRecord: this.getEmptyHealthRecord() },
        { id: 2, name: 'ĐẶNG GIA HUY', studentCode: 'SBN8390896383', classId: 201, className: 'Chồi 1', status: 'Chưa khám', healthRecord: this.getEmptyHealthRecord() },
        { id: 3, name: 'VŨ BẢO CHÂU', studentCode: 'SBN9216564959', classId: 201, className: 'Chồi 1', status: 'Đã khám', healthRecord: this.getEmptyHealthRecord() },
        { id: 4, name: 'TRẦN MINH NAM', studentCode: 'SBN5812999474', classId: 201, className: 'Chồi 1', status: 'Chưa khám', healthRecord: this.getEmptyHealthRecord() },
        { id: 5, name: 'NGUYỄN NGỌC MAI', studentCode: 'SBN7270123621', classId: 201, className: 'Chồi 1', status: 'Đã khám', healthRecord: this.getEmptyHealthRecord() },
        { id: 6, name: 'HOÀNG THỊ MAI', studentCode: 'SBN1127516941', classId: 101, className: 'Mầm 1', status: 'Chưa khám', healthRecord: this.getEmptyHealthRecord() },
        { id: 7, name: 'TRẦN NGỌC HUỆ', studentCode: 'SBN9593457527', classId: 101, className: 'Mầm 1', status: 'Chưa khám', healthRecord: this.getEmptyHealthRecord() },
        { id: 8, name: 'TRẦN THU TÚ', studentCode: 'SBN3557598696', classId: 102, className: 'Mầm 2', status: 'Đã khám', healthRecord: this.getEmptyHealthRecord() },
        { id: 9, name: 'LÊ HỮU HUY', studentCode: 'SBN1043295720', classId: 102, className: 'Mầm 2', status: 'Chưa khám', healthRecord: this.getEmptyHealthRecord() },
        { id: 10, name: 'PHẠM VĂN AN', studentCode: 'SBN1043295721', classId: 401, className: 'Nhóm 6-18 tháng', status: 'Chưa khám', healthRecord: this.getEmptyHealthRecord() },
    ];
    this.allStudents.set(students);
  }

  private getEmptyHealthRecord(): HealthRecord {
    return { tuanHoan: '', hoHap: '', tieuHoa: '', thanTietNieu: '', thanKinhTamThan: '', khamLamSangKhac: '', ketLuan: '', signature: null };
  }

  initializePeriodsForYear(year: string): void {
    this.checkupPeriodsByYear.update(map => {
      if (!map.has(year)) {
        map.set(year, [
          { id: 'batch_1', name: 'Khám đợt 1', link: null },
          { id: 'batch_2', name: 'Khám đợt 2', link: null },
        ]);
      }
      return new Map(map);
    });
  }

  goBack(): void {
    if (this.isDoctorView()) {
      this.isDoctorView.set(false);
      this.setView('linkDashboard');
      return;
    }

    if (this.currentView() === 'linkDashboard') {
      this.setView('main');
    }
  }

  logout(): void {
    this.loggedInDoctorInfo.set(null);
    this.selectedStudent.set(null); 
    this.resetDoctorForm();
    this.setView('doctorLogin');
  }

  setView(view: 'main' | 'linkDashboard' | 'doctorLogin' | 'doctorDashboard'): void {
    this.currentView.set(view);
  }

  selectYear(year: string): void {
    this.selectedYear.set(year);
    this.initializePeriodsForYear(year);
  }

  addNewYear(): void {
    const info = this.nextYearInfo();
    const now = new Date();
    // Use this for testing: const now = new Date('2026-06-01');
    if (now < info.unlockDateTime) {
      this.showYearValidationError.set(true);
      return;
    }
    this.availableYears.update(years => [...years, info.nextYear]);
    this.selectYear(info.nextYear);
  }
  
  getLinkStatus(link: GeneratedLink | null): 'active' | 'expired' | 'none' {
    if (!link) return 'none';
    return new Date() < link.expiresAt ? 'active' : 'expired';
  }

  copyLink(link: GeneratedLink): void {
    navigator.clipboard.writeText(link.url);
    this.copiedLinkId.set(link.id);
    setTimeout(() => this.copiedLinkId.set(null), 2000);
  }

  goToLoginPage(period: CheckupPeriod): void {
    this.activeLoginPeriod.set(period);
    this.resetDoctorForm();
    this.isDoctorView.set(true);
    this.setView('doctorLogin');
  }

  getLoggedInCountForPeriod(period: CheckupPeriod): number {
    return period.link?.activity.filter(a => a.status === 'Đã đăng nhập').length ?? 0;
  }
  
  showDetails(period: CheckupPeriod): void {
    this.detailedPeriod.set(period);
  }

  closeDetailsModal(): void {
    this.detailedPeriod.set(null);
  }

  generateLinkForPeriod(periodId: string): void {
    const year = parseInt(this.selectedYear().split('-')[1]);
    const today = new Date();
    // Use this for testing: const today = new Date('2026-02-01');

    if (periodId === 'batch_2' && today < new Date(`${year}-03-01`)) {
        this.showDateValidationError.set(true);
        return;
    }

    this.checkupPeriodsByYear.update(map => {
      const periods = map.get(this.selectedYear());
      if (periods) {
        const periodIndex = periods.findIndex(p => p.id === periodId);
        if (periodIndex > -1) {
          const newLink: GeneratedLink = {
            id: Date.now(),
            url: `https://school.app/exam/${this.selectedYear()}/${periodId}/${Math.random().toString(36).substring(2, 10)}`,
            createdAt: new Date(),
            expiresAt: new Date(new Date().setDate(new Date().getDate() + 7)),
            activity: this.getMockActivity(),
          };
          periods[periodIndex].link = newLink;
        }
      }
      return new Map(map);
    });
  }

  getLoggedInDoctors(activity: LinkActivity[]): LinkActivity[] {
    return activity.filter(a => a.status === 'Đã đăng nhập');
  }

  handleNameInput(event: Event): void {
    this.doctorName.set((event.target as HTMLInputElement).value);
  }
  
  markNameAsTouched(): void { this.doctorNameTouched.set(true); }

  handleCccdInput(event: Event): void {
    const input = (event.target as HTMLInputElement).value;
    this.doctorCccd.set(input.replace(/[^0-9]/g, ''));
  }
  
  markCccdAsTouched(): void { this.doctorCccdTouched.set(true); }

  toggleSpecialty(specialty: string): void {
    this.doctorSpecialties.update(specs => ({
      ...specs,
      [specialty]: !specs[specialty]
    }));
    this.doctorSpecialtiesTouched.set(true);
  }

  submitLogin(): void {
    this.doctorNameTouched.set(true);
    this.doctorCccdTouched.set(true);
    this.doctorSpecialtiesTouched.set(true);
    if (!this.isLoginFormValid()) {
      return;
    }
    this.showReviewPopup.set(true);
  }

  closeReviewModal(): void {
    this.showReviewPopup.set(false);
  }

  private _formatDoctorName(name: string): string {
    if (!name) return '';
    return name
      .trim()
      .toLowerCase()
      .split(/\s+/)
      .map(word => word.charAt(0).toUpperCase() + word.slice(1))
      .join(' ');
  }

  confirmLogin(): void {
    const period = this.activeLoginPeriod();
    if (!period?.link) return;

    const chosenSpecialties = this.selectedSpecialties();
    const existingDoctors = this.getLoggedInDoctors(period.link.activity);
    const ownCccd = this.doctorCccd();
    
    const conflicts = chosenSpecialties
      .map(spec => {
          const existingDoctor = existingDoctors.find(doc => doc.specialty === spec && doc.cccd !== ownCccd);
          return existingDoctor ? { specialty: spec, doctor: existingDoctor.name } : null;
      })
      .filter((c): c is { specialty: string; doctor: string } => c !== null);

    if (conflicts.length > 0) {
      this.conflictingSpecialties.set(conflicts);
      this.showReviewPopup.set(false);
      this.showSpecialtyConflictPopup.set(true);
      return;
    }
    
    const formattedName = this._formatDoctorName(this.doctorName());
    const newActivity: LinkActivity[] = chosenSpecialties.map(spec => ({
      name: `BS. ${formattedName}`,
      cccd: this.doctorCccd(),
      specialty: spec,
      accessTime: new Date().toLocaleString('vi-VN'),
      status: 'Đã đăng nhập',
    }));

    this.checkupPeriodsByYear.update(map => {
        const periods = map.get(this.selectedYear());
        const p = periods?.find(p => p.id === period?.id);
        if (p?.link) {
            p.link.activity.push(...newActivity);
        }
        return new Map(map);
    });
    
    this.loggedInDoctorInfo.set({ name: formattedName, specialties: chosenSpecialties });
    this.showReviewPopup.set(false);
    this.setView('doctorDashboard');
    this.showWelcomeAnimation.set(true);
  }

  startWorkingSession(): void {
    this.isWelcomeScreenExiting.set(true);
    setTimeout(() => {
      this.showWelcomeAnimation.set(false);
      this.isWelcomeScreenExiting.set(false);
    }, 500); // Match animation duration
  }

  closeSpecialtyConflictModal(): void {
    this.showSpecialtyConflictPopup.set(false);
  }

  closeDateValidationErrorModal(): void {
    this.showDateValidationError.set(false);
  }

  closeYearValidationErrorModal(): void {
    this.showYearValidationError.set(false);
  }

  resetDoctorForm(): void {
    this.doctorName.set('');
    this.doctorCccd.set('');
    this.doctorSpecialties.set({});
    this.doctorNameTouched.set(false);
    this.doctorCccdTouched.set(false);
    this.doctorSpecialtiesTouched.set(false);
  }
  
  private getMockActivity(): LinkActivity[] {
    return [
      { name: 'BS. Lê Thị B', cccd: '012345678911', specialty: 'TAI-MŨI-HỌNG', accessTime: '28/07/2024 11:45', status: 'Đã đăng nhập' },
      { name: 'BS. Nguyễn Văn C', cccd: '012345678912', specialty: 'RĂNG-HÀM-MẶT', accessTime: '28/07/2024 12:00', status: 'Đã đăng nhập' },
      { name: 'BS. Phạm Thị D', cccd: '012345678913', specialty: 'MẮT', accessTime: '29/07/2024 09:00', status: 'Đã đăng nhập' },
      { name: 'BS. Hoàng Văn E', cccd: '012345678914', specialty: 'CƠ XƯƠNG KHỚP', accessTime: '29/07/2024 09:45', status: 'Đã đăng nhập' },
      { name: 'BS. Vũ Thị F', cccd: '012345678915', specialty: 'CÁC CHUYÊN KHOA KHÁC', accessTime: '29/07/2024 10:15', status: 'Đã đăng nhập' },
      { name: 'BS. Đỗ Mạnh G', cccd: '012345678916', specialty: 'BÁC SĨ KẾT LUẬN', accessTime: '29/07/2024 11:00', status: 'Đã đăng nhập' },
    ];
  }

  // Doctor Dashboard methods
  handleGradeFilterChange(event: Event): void {
    const gradeId = (event.target as HTMLSelectElement).value;
    this.selectedGradeId.set(gradeId === 'all' ? 'all' : Number(gradeId));
    this.selectedClassId.set('all'); // Reset class filter
  }

  handleClassFilterChange(event: Event): void {
    const classIdStr = (event.target as HTMLSelectElement).value;
    const classId = classIdStr === 'all' ? 'all' : Number(classIdStr);
    this.selectedClassId.set(classId);

    if (this.selectedGradeId() === 'all' && classId !== 'all') {
        const gradeId = this.classIdToGradeIdMap.get(classId);
        if (gradeId) {
            this.selectedGradeId.set(gradeId);
        }
    }
  }

  handleSearchInput(event: Event): void {
    this.searchTerm.set((event.target as HTMLInputElement).value);
  }

  selectStudent(student: Student): void {
    this.selectedStudent.set(student);
    this.healthRecordFormTouched.set(false); // Reset validation state
    if (!student.healthRecord.signature) {
      setTimeout(() => this.initSignaturePad(), 0);
    }
  }

  updateHealthRecordField(field: keyof HealthRecord, event: Event): void {
    const value = (event.target as HTMLInputElement).value;
    this.selectedStudent.update(student => {
      if (student) {
        return { ...student, healthRecord: { ...student.healthRecord, [field]: value } };
      }
      return null;
    });
  }

  private isHealthRecordValid(record: HealthRecord): boolean {
    return !!(
        record.tuanHoan.trim() &&
        record.hoHap.trim() &&
        record.tieuHoa.trim() &&
        record.thanTietNieu.trim() &&
        record.thanKinhTamThan.trim() &&
        record.khamLamSangKhac.trim() &&
        record.ketLuan.trim() &&
        record.signature
    );
  }

  saveHealthRecord(): void {
    const currentStudent = this.selectedStudent();
    if (!currentStudent) return;

    this.healthRecordFormTouched.set(true);
    
    if (!this.isHealthRecordValid(currentStudent.healthRecord)) {
      return;
    }
    
    this.allStudents.update(students => {
      return students.map(s => 
        s.id === currentStudent.id 
          ? { ...currentStudent, status: 'Đã khám' } 
          : s
      );
    });

    this.selectedStudent.update(s => s ? { ...s, status: 'Đã khám' } : null);
    this.showSaveSuccessPopup.set(true);
  }

  closeSaveSuccessPopup(): void {
    this.showSaveSuccessPopup.set(false);
  }

  toggleUnexaminedFilter(): void {
    this.showUnexaminedOnly.update(v => !v);
  }

  // Signature Pad Methods
  private initSignaturePad(): void {
    const canvas = document.querySelector<HTMLCanvasElement>('#signature-pad');
    if (canvas) {
      this.signaturePad = new SignaturePad(canvas, {
        backgroundColor: 'rgb(255, 255, 255)'
      });
      // Handle canvas resize
      const resizeCanvas = () => {
          const ratio =  Math.max(window.devicePixelRatio || 1, 1);
          canvas.width = canvas.offsetWidth * ratio;
          canvas.height = canvas.offsetHeight * ratio;
          canvas.getContext("2d")?.scale(ratio, ratio);
          this.signaturePad.clear(); // otherwise contents will be scaled
      }
      window.addEventListener("resize", resizeCanvas);
      resizeCanvas();
    }
  }

  selectSignatureTab(tab: 'draw' | 'upload'): void {
    this.signatureTab.set(tab);
    if (tab === 'draw') {
        setTimeout(() => this.initSignaturePad(), 0);
    }
  }

  clearSignature(): void {
    if (this.signaturePad) {
      this.signaturePad.clear();
    }
  }

  applySignature(): void {
    if (this.signaturePad && !this.signaturePad.isEmpty()) {
      const signatureData = this.signaturePad.toDataURL('image/png');
      this.selectedStudent.update(student => {
        if (student) {
          return { ...student, healthRecord: { ...student.healthRecord, signature: signatureData }};
        }
        return null;
      });
    }
  }

  changeSignature(): void {
    this.selectedStudent.update(student => {
      if (student) {
        return { ...student, healthRecord: { ...student.healthRecord, signature: null }};
      }
      return null;
    });
    setTimeout(() => this.initSignaturePad(), 0);
  }

  handleSignatureUpload(event: Event): void {
    const file = (event.target as HTMLInputElement).files?.[0];
    if (!file || !file.type.startsWith('image/')) return;

    const reader = new FileReader();
    reader.onload = (e) => {
      const signatureData = e.target?.result as string;
      this.selectedStudent.update(student => {
        if (student) {
          return { ...student, healthRecord: { ...student.healthRecord, signature: signatureData }};
        }
        return null;
      });
    };
    reader.readAsDataURL(file);
  }
}
