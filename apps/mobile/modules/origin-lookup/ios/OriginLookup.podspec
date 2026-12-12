Pod::Spec.new do |s|
  s.name           = 'OriginLookup'
  s.version        = '1.0.0'
  s.summary        = 'Background continuation for the Musalytics artist-origin lookup'
  s.description    = 'Wraps BGContinuedProcessingTask (iOS 26+) and a background-safe timer.'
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
