export const jobFields = {
  lectureItem:"실무도구소개",
  instructorCareer:"강의경력표본",
  courseContentIntroduction:"수업내용표본",
  fieldStrengths:"분야강점표본",
  differentiators:"차별요소표본",
  recommendedAudience:"추천대상표본",
};

export const profileAnswers = {
  ...jobFields,realName:"강사실명표본",nickname:"강사별칭표본",phone:"010-0000-3901",email:"qa-profile@example.invalid",
  availableStudentCandidates:[{name:"후보실명표본",nickname:"후보별칭표본",phone:"010-0000-3902"}],
  residence:"비공개거주지표본",filmingLocations:"비공개촬영지표본",
  instagramAccountId:"private-handle-fixture",instagramAccountPassword:"private-password-fixture",
  infokLinkPassword:"private-infok-fixture",twoFactorSecurity:"private-2fa-fixture",
  materialsUrls:["https://example.invalid/private-material-fixture"],youtubeApplication:{goals:"미포함희망표본"},
  monthlyRevenue:123456789,
};

export const privateProfileMarkers = /010-?0000|390[12]|qa-profile|example\.invalid|비공개거주지|비공개촬영지|private-(?:handle|password|infok|2fa|material|photo|token)-fixture|미포함희망표본|123456789/i;
