Pod::Spec.new do |s|
  s.name           = 'BackupExclusion'
  s.version        = '1.0.0'
  s.summary        = 'Marks Musalytics data folders as excluded from iCloud / device backup'
  s.description    = 'Sets NSURLIsExcludedFromBackupKey on a path.'
  s.license        = 'MIT'
  s.author         = 'Musalytics'
  s.homepage       = 'https://github.com/raphvallee/YoutubeAnalytics'
  s.platforms      = {
    :ios => '16.4'
  }
  s.swift_version  = '5.9'
  s.source         = { git: '' }
  s.static_framework = true

  s.dependency 'ExpoModulesCore'

  s.source_files = "**/*.{h,m,swift}"
  s.pod_target_xcconfig = {
    'DEFINES_MODULE' => 'YES',
    'SWIFT_COMPILATION_MODE' => 'wholemodule'
  }
end
