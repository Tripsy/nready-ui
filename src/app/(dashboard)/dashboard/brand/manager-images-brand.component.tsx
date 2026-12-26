'use client';

import { useMemo } from 'react';
import { ManagerImages } from '@/components/manager-images.component';
import { hasPermission } from '@/models/account.model';
import type { BrandModel } from '@/models/brand.model';
import { ImageSectionEnum, ImageTypeEnum } from '@/models/image.model';
import { useAuth } from '@/providers/auth.provider';

/* A brand carries a single logo - no gallery, so the manager renders only the logo slot. */
const IMAGE_TYPES = [ImageTypeEnum.LOGO];

export function ManagerImagesBrand({
	uid,
	entries,
}: {
	uid: string;
	entries: BrandModel[];
}) {
	const { auth } = useAuth();

	const model = entries[0];

	const permissions = useMemo(
		() => ({
			edit: !model.deleted_at && hasPermission(auth, 'brand', 'update'),
		}),
		[model.deleted_at, auth],
	);

	return (
		<ManagerImages
			section={ImageSectionEnum.BRAND}
			entity_id={model.id}
			types={IMAGE_TYPES}
			permissions={permissions}
			windowUid={uid}
		/>
	);
}
