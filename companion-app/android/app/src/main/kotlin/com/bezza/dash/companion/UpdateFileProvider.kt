package com.bezza.dash.companion

import androidx.core.content.FileProvider

/** Own subclass so the manifest entry never clashes with other FileProviders. */
class UpdateFileProvider : FileProvider()
